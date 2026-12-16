/**
 * Student Dashboard logic:
 * keeps Overview clean (summary only), renders Profile (photo upload + USN/Branch + password change),
 * Chart.js progress charts, searchable marks table, all-semester SGPA/CGPA transcript & calculator,
 * and teacher remarks.
 */
let studentProfileData = null;
let studentTranscriptData = null;
let selectedStudentSemFilter = "all";
let chartsRendered = false;

let studentCalcRows = [
  { id: 1, name: "Subject 1", credits: 4, marks: 84 },
  { id: 2, name: "Subject 2", credits: 4, marks: 76 },
  { id: 3, name: "Subject 3", credits: 3, marks: 80 }
];
let nextStuCalcId = 4;

/** Formats an optional numeric score cleanly for table display. */
function fmtScore(val) {
  return val === null || val === undefined ? "-" : val;
}

function showProfileBanner(type, msg) {
  const err = document.getElementById("profileError");
  const ok = document.getElementById("profileSuccess");
  err.style.display = "none";
  ok.style.display = "none";
  if (type === "error") {
    err.textContent = msg;
    err.style.display = "block";
  } else {
    ok.textContent = msg;
    ok.style.display = "block";
  }
}

/** Updates student avatar displays across Overview and Profile views. */
function syncStudentAvatars() {
  if (!studentProfileData) return;
  const html = renderAvatarContent(studentProfileData.photoUrl, studentProfileData.name);
  document.getElementById("overviewAvatar").innerHTML = html;
  document.getElementById("profilePhotoBox").innerHTML = html;
  document.getElementById("removePhotoBtn").style.display = studentProfileData.photoUrl ? "inline-flex" : "none";
}

/** Renders the filtered subject-wise marks and attendance table. */
function renderMarksTable() {
  const query = document.getElementById("subjectSearch").value.trim().toLowerCase();
  const rows = (studentProfileData.subjectRows || []).filter((r) =>
    r.subjectName.toLowerCase().includes(query) ||
    r.subjectCode.toLowerCase().includes(query)
  );

  const tbody = document.getElementById("marksTableBody");
  tbody.innerHTML = rows.map((r) => `
    <tr class="${r.weak ? "row-weak" : ""}">
      <td><strong>${escapeHtml(r.subjectCode)}</strong> · ${escapeHtml(r.subjectName)}</td>
      <td class="tabular-nums">${fmtScore(r.UNIT_TEST_1)}</td>
      <td class="tabular-nums">${fmtScore(r.UNIT_TEST_2)}</td>
      <td class="tabular-nums">${fmtScore(r.MIDTERM)}</td>
      <td class="tabular-nums">${fmtScore(r.FINAL)}</td>
      <td class="tabular-nums">${fmtScore(r.ASSIGNMENT)}</td>
      <td class="tabular-nums">${r.averagePercentage !== null ? r.averagePercentage + "%" : "-"}</td>
      <td>${escapeHtml(r.grade)}</td>
      <td class="tabular-nums ${r.attendancePercentage !== null && r.attendancePercentage < 75 ? "status-warn" : ""}">
        ${r.attendancePercentage !== null ? r.attendancePercentage + "%" : "-"}
      </td>
      <td class="${r.weak ? "status-fail" : "status-pass"}">
        ${r.weak ? "Weak (<40%)" : (r.averagePercentage !== null ? "Satisfactory" : "Pending")}
      </td>
    </tr>
  `).join("");
}

/** Renders the Chart.js Line Chart and Bar Chart when the Charts section is opened. */
function renderCharts(profile) {
  if (chartsRendered) return;
  chartsRendered = true;

  const trendLabels = Object.keys(profile.examTrend || {});
  const trendValues = Object.values(profile.examTrend || {});

  new Chart(document.getElementById("examTrendChart"), {
    type: "line",
    data: {
      labels: trendLabels,
      datasets: [{
        label: "Average Score (%)",
        data: trendValues,
        borderColor: "#1d4ed8",
        backgroundColor: "rgba(29, 78, 216, 0.12)",
        fill: true,
        tension: 0.25
      }]
    },
    options: { scales: { y: { beginAtZero: true, max: 100 } } }
  });

  const palette = ["#2563eb", "#0d9488", "#4f46e5", "#0284c7", "#7c3aed"];
  const subLabels = (profile.subjectRows || []).map((r) => r.subjectCode);
  const subValues = (profile.subjectRows || []).map((r) => r.averagePercentage ?? 0);
  const barColors = (profile.subjectRows || []).map((r, idx) =>
    r.weak ? "#dc2626" : palette[idx % palette.length]
  );

  new Chart(document.getElementById("subjectBarChart"), {
    type: "bar",
    data: {
      labels: subLabels,
      datasets: [{
        label: "Subject Average (%)",
        data: subValues,
        backgroundColor: barColors
      }]
    },
    options: { scales: { y: { beginAtZero: true, max: 100 } } }
  });
}

/** Fetches and renders the student's multi-semester SGPA/CGPA transcript. */
async function loadStudentSemesters() {
  const res = await fetch("/api/student/semesters");
  if (!res.ok) return;
  studentTranscriptData = await res.json();
  renderStudentSemesters();
}

function renderStudentSemesters() {
  if (!studentTranscriptData) return;
  document.getElementById("sSemCgpa").textContent = `${Number(studentTranscriptData.cgpa).toFixed(2)} / 10`;
  document.getElementById("sSemCount").textContent = studentTranscriptData.totalSemesters;
  document.getElementById("sSemCredits").textContent = studentTranscriptData.totalCredits;

  const sems = studentTranscriptData.semesters || [];
  const filterRow = document.getElementById("sSemFilterRow");
  const cardsEl = document.getElementById("sSemCardsContainer");

  if (sems.length === 0) {
    filterRow.innerHTML = "";
    cardsEl.innerHTML = '<div class="panel"><p>No semester records posted by your teacher yet. Use the calculator below to estimate SGPA &amp; CGPA.</p></div>';
    return;
  }

  filterRow.innerHTML = [
    `<button type="button" class="sem-filter-btn ${selectedStudentSemFilter === "all" ? "active" : ""}" onclick="setStudentSemFilter('all')">All Semesters (${sems.length})</button>`,
    ...sems.map((s) => `<button type="button" class="sem-filter-btn ${selectedStudentSemFilter === String(s.semester) ? "active" : ""}" onclick="setStudentSemFilter('${s.semester}')">Sem ${s.semester} · SGPA ${Number(s.sgpa).toFixed(2)}</button>`)
  ].join("");

  const visible = selectedStudentSemFilter === "all"
    ? sems
    : sems.filter((s) => String(s.semester) === selectedStudentSemFilter);

  cardsEl.innerHTML = visible.map((sem) => `
    <div class="panel">
      <div class="table-toolbar">
        <div>
          <h3 style="font-size: 16px; color: #1e3a8a;">Semester ${sem.semester}</h3>
          <p style="font-size: 13px; color: var(--muted);">
            Credits: <strong>${sem.totalCredits}</strong> · Avg Marks: <strong>${sem.averageMarks}%</strong> · Passed: <strong>${sem.passedCount}/${sem.totalSubjects}</strong>
          </p>
        </div>
        <div style="font-size: 16px; font-weight: 700; color: #4338ca;" class="tabular-nums">
          SGPA: ${Number(sem.sgpa).toFixed(2)} / 10
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Subject Name</th>
              <th>Credits</th>
              <th>Marks</th>
              <th>Grade</th>
              <th>Grade Point</th>
              <th>Credit Points</th>
            </tr>
          </thead>
          <tbody>
            ${(sem.subjects || []).map((sub) => `
              <tr>
                <td><span class="mono-code">${escapeHtml(sub.subjectCode)}</span></td>
                <td>${escapeHtml(sub.subjectName)}</td>
                <td class="tabular-nums">${sub.credits}</td>
                <td class="tabular-nums">${sub.marks}%</td>
                <td><strong>${escapeHtml(sub.grade)}</strong></td>
                <td class="tabular-nums">${sub.gradePoint}</td>
                <td class="tabular-nums">${sub.creditPoints}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `).join("");
}

function setStudentSemFilter(val) {
  selectedStudentSemFilter = val;
  renderStudentSemesters();
}

/** Interactive SGPA & CGPA calculator in the Student portal. */
function renderStudentCalculator() {
  const tbody = document.getElementById("sCalcRowsBody");
  tbody.innerHTML = studentCalcRows.map((row) => {
    const { grade, gradePoint } = marksToGpaScale(row.marks);
    return `
      <tr>
        <td>
          <input type="text" class="form-control" value="${escapeHtml(row.name)}"
            oninput="updateStudentCalcRow(${row.id}, 'name', this.value)" />
        </td>
        <td style="max-width: 110px;">
          <input type="number" class="form-control tabular-nums" min="0.5" max="20" step="0.5" value="${row.credits}"
            oninput="updateStudentCalcRow(${row.id}, 'credits', this.value)" />
        </td>
        <td style="max-width: 120px;">
          <input type="number" class="form-control tabular-nums" min="0" max="100" step="0.5" value="${row.marks}"
            oninput="updateStudentCalcRow(${row.id}, 'marks', this.value)" />
        </td>
        <td class="tabular-nums"><strong>${gradePoint}</strong> (${grade})</td>
        <td>
          <button type="button" class="btn btn-danger btn-sm" onclick="removeStudentCalcRow(${row.id})">Remove</button>
        </td>
      </tr>
    `;
  }).join("");

  updateStudentCalcOutputs();
}

function updateStudentCalcRow(id, field, val) {
  const row = studentCalcRows.find((r) => r.id === id);
  if (!row) return;
  row[field] = field === "name" ? val : Number(val);
  updateStudentCalcOutputs();
  const rows = document.getElementById("sCalcRowsBody").querySelectorAll("tr");
  studentCalcRows.forEach((r, idx) => {
    if (rows[idx]) {
      const { grade, gradePoint } = marksToGpaScale(r.marks);
      rows[idx].children[3].innerHTML = `<strong>${gradePoint}</strong> (${grade})`;
    }
  });
}

function removeStudentCalcRow(id) {
  if (studentCalcRows.length <= 1) return;
  studentCalcRows = studentCalcRows.filter((r) => r.id !== id);
  renderStudentCalculator();
}

function updateStudentCalcOutputs() {
  const { sgpa, totalCredits } = computeCalculatorSgpa(studentCalcRows);
  const prevCgpa = document.getElementById("sPrevCgpa").value;
  const prevCredits = document.getElementById("sPrevCredits").value;
  const cgpa = computeProjectedCgpa(prevCgpa, prevCredits, sgpa, totalCredits);

  document.getElementById("sCalcSgpaOut").textContent = sgpa.toFixed(2);
  document.getElementById("sCalcCgpaOut").textContent = cgpa.toFixed(2);
}

document.addEventListener("DOMContentLoaded", async () => {
  const user = await enforcePageRole("STUDENT");
  if (!user) return;
  document.getElementById("sidebarStudentUser").textContent = user.username;

  // Sidebar tab switching so only selected section is visible
  document.querySelectorAll(".nav-item[data-section]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-item[data-section]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      const sec = btn.dataset.section;
      document.querySelectorAll(".stu-section").forEach((el) => (el.style.display = "none"));
      document.getElementById(`stu-sec-${sec}`).style.display = sec === "charts" ? "grid" : "block";
      document.getElementById("studentPageTitle").textContent = `Student Academic Dashboard · ${btn.textContent}`;

      if (sec === "charts" && studentProfileData) {
        renderCharts(studentProfileData);
      }
      if (sec === "semesters" && !studentTranscriptData) {
        loadStudentSemesters();
      }
    });
  });

  const res = await fetch("/api/student/profile");
  if (res.status === 403) {
    window.location.href = "/access-denied.html";
    return;
  }
  studentProfileData = await res.json();

  document.getElementById("stuName").textContent = studentProfileData.name;
  document.getElementById("stuMeta").textContent =
    `USN: ${studentProfileData.rollNumber} · Branch: ${studentProfileData.className}`;

  document.getElementById("profName").textContent = studentProfileData.name;
  document.getElementById("profUsn").textContent = studentProfileData.rollNumber;
  document.getElementById("profBranch").textContent = studentProfileData.className;
  document.getElementById("profUsername").textContent = studentProfileData.username;
  syncStudentAvatars();

  document.getElementById("kpiOverall").textContent = `${studentProfileData.overallPercentage}%`;
  document.getElementById("kpiTotals").textContent =
    `${studentProfileData.totalObtained} / ${studentProfileData.totalMax} marks`;
  document.getElementById("kpiGrade").textContent = studentProfileData.grade;
  const statusEl = document.getElementById("kpiStatus");
  statusEl.textContent = studentProfileData.status;
  statusEl.className = `kpi-sub ${studentProfileData.status === "Pass" ? "status-pass" : "status-fail"}`;

  document.getElementById("kpiRank").textContent =
    `Rank ${studentProfileData.classRank} of ${studentProfileData.totalStudents}`;
  document.getElementById("kpiAttendance").textContent = `${studentProfileData.overallAttendance}%`;

  if (studentProfileData.weakSubjects && studentProfileData.weakSubjects.length > 0) {
    document.getElementById("weakAlert").style.display = "block";
    document.getElementById("weakAlertText").textContent =
      `You are currently below 40% in: ${studentProfileData.weakSubjects.join(", ")}.`;
  }

  const remarksEl = document.getElementById("studentRemarksList");
  const remarks = studentProfileData.remarks || [];
  remarksEl.innerHTML = remarks.length === 0
    ? "<p>No teacher remarks posted yet.</p>"
    : remarks.map((r) => `
      <div style="border-bottom: 1px solid var(--border); padding: 12px 0;">
        <p style="margin-bottom: 4px;">${escapeHtml(r.message)}</p>
        <small style="color: var(--muted);">From ${escapeHtml(r.authorName)} · ${escapeHtml(String(r.createdAt).slice(0, 16).replace("T", " "))}</small>
      </div>
    `).join("");

  // Profile photo upload handler
  document.getElementById("photoUploadInput").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      return showProfileBanner("error", "Please select an image smaller than 1.5 MB.");
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const photoUrl = String(reader.result || "");
      const putRes = await fetch("/api/student/photo", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoUrl })
      });
      const data = await putRes.json();
      if (!putRes.ok) return showProfileBanner("error", data.error || "Could not update photo.");
      studentProfileData.photoUrl = data.photoUrl;
      syncStudentAvatars();
      showProfileBanner("success", data.message);
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("removePhotoBtn").addEventListener("click", async () => {
    const putRes = await fetch("/api/student/photo", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photoUrl: "" })
    });
    const data = await putRes.json();
    if (!putRes.ok) return showProfileBanner("error", data.error || "Could not remove photo.");
    studentProfileData.photoUrl = null;
    syncStudentAvatars();
    showProfileBanner("success", data.message);
  });

  // Password change handler
  document.getElementById("changePasswordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById("currPassInput").value;
    const newPassword = document.getElementById("newPassInput").value;
    const confirmPass = document.getElementById("confirmNewPassInput").value;

    if (!currentPassword || newPassword.length < 6) {
      return showProfileBanner("error", "Enter current password and a new password of at least 6 characters.");
    }
    if (newPassword !== confirmPass) {
      return showProfileBanner("error", "New password and confirmation do not match.");
    }

    const putRes = await fetch("/api/student/password", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const data = await putRes.json();
    if (!putRes.ok) return showProfileBanner("error", data.error || "Could not update password.");
    document.getElementById("changePasswordForm").reset();
    showProfileBanner("success", data.message);
  });

  // Student calculator listeners
  document.getElementById("sCalcAddRowBtn").addEventListener("click", () => {
    studentCalcRows.push({ id: nextStuCalcId++, name: `Subject ${nextStuCalcId - 1}`, credits: 3, marks: 75 });
    renderStudentCalculator();
  });
  document.getElementById("sPrevCgpa").addEventListener("input", updateStudentCalcOutputs);
  document.getElementById("sPrevCredits").addEventListener("input", updateStudentCalcOutputs);

  document.getElementById("subjectSearch").addEventListener("input", renderMarksTable);
  renderMarksTable();
  renderStudentCalculator();
  loadStudentSemesters();
});
