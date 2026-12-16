/**
 * Teacher Dashboard logic:
 * manages teacher-scoped class data, sidebar navigation, student CRUD with photo/password visibility,
 * inline password reset & delete confirmation, subjects CRUD, marks, attendance,
 * semester SGPA/CGPA transcripts + calculator, and remarks.
 */
let dashboardData = { students: [], subjects: [] };
let sortField = "rollNumber";
let sortAsc = true;
const revealedPasswords = new Set();
let pendingResetId = null;
let pendingDeleteId = null;
let activeTranscript = null;
let selectedTeacherSemFilter = "all";

let teacherCalcRows = [
  { id: 1, name: "Subject 1", credits: 4, marks: 85 },
  { id: 2, name: "Subject 2", credits: 4, marks: 78 },
  { id: 3, name: "Subject 3", credits: 3, marks: 82 }
];
let nextCalcRowId = 4;

/**
 * Displays a feedback banner (success or error) at the top of the workspace.
 */
function showBanner(type, message) {
  const err = document.getElementById("globalError");
  const ok = document.getElementById("globalSuccess");
  err.style.display = "none";
  ok.style.display = "none";
  if (type === "error") {
    err.textContent = message;
    err.style.display = "block";
  } else {
    ok.textContent = message;
    ok.style.display = "block";
  }
}

/**
 * Loads full dashboard metrics, students, and subjects from /api/teacher/dashboard.
 */
async function loadDashboard() {
  const res = await fetch("/api/teacher/dashboard");
  if (res.status === 403) {
    window.location.href = "/access-denied.html";
    return;
  }
  dashboardData = await res.json();
  renderOverview();
  renderStudentsTable();
  renderSubjectsTable();
  populateDropdowns();
  loadRemarks();
  loadSelectedStudentSemesters();
}

/**
 * Renders KPI cards and the Students Needing Attention table.
 */
function renderOverview() {
  document.getElementById("kpiTotal").textContent = dashboardData.totalStudents;
  document.getElementById("kpiAvg").textContent = `${dashboardData.classAverage}%`;

  const top = dashboardData.topPerformer;
  document.getElementById("kpiTop").textContent = top ? top.name : "No marks yet";
  document.getElementById("kpiTopSub").textContent = top
    ? `${top.rollNumber} · ${top.overallPercentage}% (${top.grade})`
    : "-";

  document.getElementById("kpiAttention").textContent = dashboardData.attentionCount;

  const tbody = document.getElementById("attentionTableBody");
  const list = dashboardData.studentsNeedingAttention || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5">All students in your class are currently meeting academic and attendance thresholds.</td></tr>';
    return;
  }
  tbody.innerHTML = list.map((s) => `
    <tr>
      <td class="tabular-nums">${escapeHtml(s.rollNumber)}</td>
      <td>${escapeHtml(s.name)}</td>
      <td class="tabular-nums status-fail">${s.overallPercentage}%</td>
      <td class="tabular-nums">${s.overallAttendance}%</td>
      <td>${s.weakSubjects.length ? escapeHtml(s.weakSubjects.join(", ")) : "Low attendance"}</td>
    </tr>
  `).join("");
}

/**
 * Toggles password visibility for a specific student row in the teacher's table.
 */
function togglePasswordVisibility(studentId) {
  if (revealedPasswords.has(studentId)) {
    revealedPasswords.delete(studentId);
  } else {
    revealedPasswords.add(studentId);
  }
  renderStudentsTable();
}

/**
 * Opens the Student Profile Viewer Card displaying photo, USN, branch, username, and visible password.
 */
function openStudentProfileCard(studentId) {
  const stu = (dashboardData.students || []).find((s) => s.id === studentId);
  if (!stu) return;

  const avatarEl = document.getElementById("profileViewerAvatar");
  avatarEl.innerHTML = renderAvatarContent(stu.photoUrl, stu.name);
  document.getElementById("profileViewerName").textContent = stu.name;
  document.getElementById("profileViewerMeta").textContent = `${stu.rollNumber} · ${stu.className}`;
  document.getElementById("pvUsn").textContent = stu.rollNumber;
  document.getElementById("pvBranch").textContent = stu.className;
  document.getElementById("pvUsername").textContent = stu.username;
  document.getElementById("pvPassword").textContent = stu.visiblePassword || "Not stored (reset to view)";
  document.getElementById("pvScore").textContent = `${stu.overallPercentage}% (${stu.grade})`;
  document.getElementById("pvAttendance").textContent = `${stu.overallAttendance}%`;
  document.getElementById("studentProfileModalCard").style.display = "block";
}

/**
 * Renders the searchable, sortable Student Records table with avatar and password visibility toggle.
 */
function renderStudentsTable() {
  const query = document.getElementById("studentSearch").value.trim().toLowerCase();
  const filtered = (dashboardData.students || []).filter((s) =>
    s.name.toLowerCase().includes(query) ||
    s.rollNumber.toLowerCase().includes(query) ||
    s.className.toLowerCase().includes(query) ||
    s.username.toLowerCase().includes(query)
  );

  filtered.sort((a, b) => {
    const valA = a[sortField] ?? "";
    const valB = b[sortField] ?? "";
    if (typeof valA === "number" && typeof valB === "number") {
      return sortAsc ? valA - valB : valB - valA;
    }
    return sortAsc
      ? String(valA).localeCompare(String(valB))
      : String(valB).localeCompare(String(valA));
  });

  const tbody = document.getElementById("studentsTableBody");
  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7">No matching student records found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((s) => {
    const isShown = revealedPasswords.has(s.id);
    const pwdDisplay = s.visiblePassword
      ? (isShown ? escapeHtml(s.visiblePassword) : "••••••••")
      : (s.hasPassword ? "Reset to view" : "Not set");

    return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="avatar-sm">${renderAvatarContent(s.photoUrl, s.name)}</div>
            <div>
              <div style="font-weight:700;">${escapeHtml(s.name)}</div>
              <div class="tabular-nums" style="font-size:12px;color:var(--muted);">${escapeHtml(s.rollNumber)}</div>
            </div>
          </div>
        </td>
        <td>${escapeHtml(s.className)}</td>
        <td>
          <div style="font-weight:600;">${escapeHtml(s.username)}</div>
          <div style="display:flex;align-items:center;gap:6px;margin-top:2px;">
            <span class="mono-code">${pwdDisplay}</span>
            ${s.visiblePassword ? `<button type="button" class="btn btn-outline btn-sm" style="padding:2px 8px;font-size:11px;" onclick="togglePasswordVisibility(${s.id})">${isShown ? "Hide" : "Show"}</button>` : ""}
          </div>
        </td>
        <td class="tabular-nums">${s.overallPercentage}%</td>
        <td>${escapeHtml(s.grade)}</td>
        <td class="${s.status === "Pass" ? "status-pass" : "status-fail"}">${escapeHtml(s.status)}</td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" onclick="openStudentProfileCard(${s.id})">Profile</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="startEditStudent(${s.id})">Edit</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="openResetPasswordPanel(${s.id}, '${escapeHtml(s.name)}')">Reset Password</button>
            <button type="button" class="btn btn-danger btn-sm" onclick="openDeleteStudentPanel(${s.id}, '${escapeHtml(s.name)}')">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

/**
 * Renders the teacher's Subjects table with Delete buttons.
 */
function renderSubjectsTable() {
  const tbody = document.getElementById("subjectsTableBody");
  const list = dashboardData.subjects || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3">No subjects added yet.</td></tr>';
    return;
  }
  tbody.innerHTML = list.map((sub) => `
    <tr>
      <td><span class="mono-code">${escapeHtml(sub.code)}</span></td>
      <td>${escapeHtml(sub.name)}</td>
      <td>
        <button type="button" class="btn btn-danger btn-sm" onclick="deleteSubject(${sub.id})">Delete</button>
      </td>
    </tr>
  `).join("");
}

/**
 * Populates student and subject <select> dropdowns across Marks, Attendance, Semester & Remarks forms.
 */
function populateDropdowns() {
  const studentOpts = (dashboardData.students || []).map((s) =>
    `<option value="${s.id}">${escapeHtml(s.rollNumber)} - ${escapeHtml(s.name)}</option>`
  ).join("");
  const subjectOpts = (dashboardData.subjects || []).map((sub) =>
    `<option value="${sub.id}">${escapeHtml(sub.code)} - ${escapeHtml(sub.name)}</option>`
  ).join("");

  ["marksStudent", "attStudent", "remarkStudent", "semStudentSelect"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = el.value;
    el.innerHTML = studentOpts || '<option value="">No students yet</option>';
    if (prev && (dashboardData.students || []).some((s) => String(s.id) === String(prev))) {
      el.value = prev;
    }
  });

  ["marksSubject", "attSubject"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = el.value;
    el.innerHTML = subjectOpts || '<option value="">No subjects yet</option>';
    if (prev && (dashboardData.subjects || []).some((sub) => String(sub.id) === String(prev))) {
      el.value = prev;
    }
  });
}

/**
 * Loads remarks for the student selected in the Remarks tab.
 */
async function loadRemarks() {
  const studentId = document.getElementById("remarkStudent").value;
  const container = document.getElementById("remarksList");
  if (!studentId) {
    container.innerHTML = "<p>Add a student first to view remarks.</p>";
    return;
  }
  const res = await fetch(`/api/teacher/students/${studentId}/remarks`);
  const list = await res.json();
  if (!res.ok || list.length === 0) {
    container.innerHTML = "<p>No remarks posted for this student yet.</p>";
    return;
  }
  container.innerHTML = list.map((r) => `
    <div style="border-bottom: 1px solid var(--border); padding: 12px 0; display: flex; justify-content: space-between; gap: 12px;">
      <div>
        <p style="margin-bottom: 4px;">${escapeHtml(r.message)}</p>
        <small style="color: var(--muted);">By ${escapeHtml(r.authorName)} · ${escapeHtml(String(r.createdAt).slice(0, 16).replace("T", " "))}</small>
      </div>
      <button type="button" class="btn btn-danger btn-sm" onclick="deleteRemark(${r.id})">Delete</button>
    </div>
  `).join("");
}

/**
 * Loads semester records and SGPA/CGPA transcript for the selected student.
 */
async function loadSelectedStudentSemesters() {
  const studentId = document.getElementById("semStudentSelect").value;
  const cardsEl = document.getElementById("tSemCardsContainer");
  const filterRow = document.getElementById("tSemFilterRow");

  if (!studentId) {
    document.getElementById("tSemCgpa").textContent = "0.00 / 10";
    document.getElementById("tSemCount").textContent = "0";
    document.getElementById("tSemCredits").textContent = "0";
    filterRow.innerHTML = "";
    cardsEl.innerHTML = '<div class="panel"><p>Create a student first to record semester grades.</p></div>';
    return;
  }

  const res = await fetch(`/api/teacher/students/${studentId}/semesters`);
  if (!res.ok) return;
  activeTranscript = await res.json();
  renderTeacherSemesters();
}

/**
 * Renders the selected student's semester filter tabs and SGPA subject tables.
 */
function renderTeacherSemesters() {
  if (!activeTranscript) return;
  document.getElementById("tSemCgpa").textContent = `${Number(activeTranscript.cgpa).toFixed(2)} / 10`;
  document.getElementById("tSemCount").textContent = activeTranscript.totalSemesters;
  document.getElementById("tSemCredits").textContent = activeTranscript.totalCredits;

  const sems = activeTranscript.semesters || [];
  const filterRow = document.getElementById("tSemFilterRow");
  const cardsEl = document.getElementById("tSemCardsContainer");

  if (sems.length === 0) {
    filterRow.innerHTML = "";
    cardsEl.innerHTML = '<div class="panel"><p>No semester records entered yet for this student.</p></div>';
    return;
  }

  const buttons = [
    `<button type="button" class="sem-filter-btn ${selectedTeacherSemFilter === "all" ? "active" : ""}" onclick="setTeacherSemFilter('all')">All Semesters (${sems.length})</button>`,
    ...sems.map((s) => `<button type="button" class="sem-filter-btn ${selectedTeacherSemFilter === String(s.semester) ? "active" : ""}" onclick="setTeacherSemFilter('${s.semester}')">Sem ${s.semester} · SGPA ${Number(s.sgpa).toFixed(2)}</button>`)
  ];
  filterRow.innerHTML = buttons.join("");

  const visible = selectedTeacherSemFilter === "all"
    ? sems
    : sems.filter((s) => String(s.semester) === selectedTeacherSemFilter);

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
              <th>Grade Pt</th>
              <th>Action</th>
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
                <td>
                  <button type="button" class="btn btn-danger btn-sm" onclick="deleteSemesterRecord(${sub.id})">Delete</button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `).join("");
}

function setTeacherSemFilter(val) {
  selectedTeacherSemFilter = val;
  renderTeacherSemesters();
}

/**
 * Deletes a semester subject record and refreshes transcript.
 */
async function deleteSemesterRecord(recordId) {
  const res = await fetch(`/api/teacher/semester-records/${recordId}`, { method: "DELETE" });
  const data = await res.json();
  if (!res.ok) return showBanner("error", data.error || "Could not delete record.");
  activeTranscript = data;
  showBanner("success", "Semester subject record deleted.");
  renderTeacherSemesters();
}

/**
 * Renders the interactive SGPA & CGPA calculator table for the teacher tab.
 */
function renderTeacherCalculator() {
  const tbody = document.getElementById("tCalcRowsBody");
  tbody.innerHTML = teacherCalcRows.map((row) => {
    const { grade, gradePoint } = marksToGpaScale(row.marks);
    return `
      <tr>
        <td>
          <input type="text" class="form-control" value="${escapeHtml(row.name)}"
            oninput="updateTeacherCalcRow(${row.id}, 'name', this.value)" />
        </td>
        <td style="max-width: 110px;">
          <input type="number" class="form-control tabular-nums" min="0.5" max="20" step="0.5" value="${row.credits}"
            oninput="updateTeacherCalcRow(${row.id}, 'credits', this.value)" />
        </td>
        <td style="max-width: 120px;">
          <input type="number" class="form-control tabular-nums" min="0" max="100" step="0.5" value="${row.marks}"
            oninput="updateTeacherCalcRow(${row.id}, 'marks', this.value)" />
        </td>
        <td class="tabular-nums"><strong>${gradePoint}</strong> (${grade})</td>
        <td>
          <button type="button" class="btn btn-danger btn-sm" onclick="removeTeacherCalcRow(${row.id})">Remove</button>
        </td>
      </tr>
    `;
  }).join("");

  updateTeacherCalcOutputs();
}

function updateTeacherCalcRow(id, field, val) {
  const row = teacherCalcRows.find((r) => r.id === id);
  if (!row) return;
  row[field] = field === "name" ? val : Number(val);
  updateTeacherCalcOutputs();
  // Re-render only grade points cleanly on marks change without losing input focus
  const rows = document.getElementById("tCalcRowsBody").querySelectorAll("tr");
  teacherCalcRows.forEach((r, idx) => {
    if (rows[idx]) {
      const { grade, gradePoint } = marksToGpaScale(r.marks);
      rows[idx].children[3].innerHTML = `<strong>${gradePoint}</strong> (${grade})`;
    }
  });
}

function removeTeacherCalcRow(id) {
  if (teacherCalcRows.length <= 1) return;
  teacherCalcRows = teacherCalcRows.filter((r) => r.id !== id);
  renderTeacherCalculator();
}

function updateTeacherCalcOutputs() {
  const { sgpa, totalCredits } = computeCalculatorSgpa(teacherCalcRows);
  const prevCgpa = document.getElementById("tPrevCgpa").value;
  const prevCredits = document.getElementById("tPrevCredits").value;
  const cgpa = computeProjectedCgpa(prevCgpa, prevCredits, sgpa, totalCredits);

  document.getElementById("tCalcSgpaOut").textContent = sgpa.toFixed(2);
  document.getElementById("tCalcCgpaOut").textContent = cgpa.toFixed(2);
}

/**
 * Fills the student form for editing an existing student profile.
 */
function startEditStudent(id) {
  const stu = dashboardData.students.find((s) => s.id === id);
  if (!stu) return;
  document.getElementById("editStudentId").value = stu.id;
  document.getElementById("stuName").value = stu.name;
  document.getElementById("stuRoll").value = stu.rollNumber;
  document.getElementById("stuClass").value = stu.className;
  document.getElementById("stuUserWrap").style.display = "none";
  document.getElementById("stuPassWrap").style.display = "none";
  document.getElementById("studentFormTitle").textContent = "Edit Student Profile";
  document.getElementById("cancelEditBtn").style.display = "inline-flex";
}

/**
 * Resets the student form back to Create mode.
 */
function resetStudentForm() {
  document.getElementById("studentForm").reset();
  document.getElementById("editStudentId").value = "";
  document.getElementById("stuUserWrap").style.display = "block";
  document.getElementById("stuPassWrap").style.display = "block";
  document.getElementById("studentFormTitle").textContent = "Create Student Account";
  document.getElementById("cancelEditBtn").style.display = "none";
}

/**
 * Opens inline password reset panel instead of browser prompt().
 */
function openResetPasswordPanel(id, name) {
  pendingResetId = id;
  document.getElementById("resetTargetName").textContent = name;
  document.getElementById("resetNewPasswordInput").value = "";
  document.getElementById("deleteConfirmPanel").style.display = "none";
  document.getElementById("resetPasswordPanel").style.display = "block";
}

/**
 * Opens inline delete confirmation panel instead of browser confirm().
 */
function openDeleteStudentPanel(id, name) {
  pendingDeleteId = id;
  document.getElementById("deleteTargetName").textContent = name;
  document.getElementById("resetPasswordPanel").style.display = "none";
  document.getElementById("deleteConfirmPanel").style.display = "block";
}

/**
 * Deletes a subject owned by this teacher.
 */
async function deleteSubject(id) {
  const res = await fetch(`/api/teacher/subjects/${id}`, { method: "DELETE" });
  const data = await res.json();
  if (!res.ok) return showBanner("error", data.error || "Could not delete subject.");
  showBanner("success", data.message);
  loadDashboard();
}

/**
 * Deletes a teacher remark by ID.
 */
async function deleteRemark(id) {
  const res = await fetch(`/api/teacher/remarks/${id}`, { method: "DELETE" });
  const data = await res.json();
  if (!res.ok) return showBanner("error", data.error || "Could not delete remark.");
  showBanner("success", "Remark deleted.");
  loadRemarks();
}

document.addEventListener("DOMContentLoaded", async () => {
  const user = await enforcePageRole("TEACHER");
  if (!user) return;
  document.getElementById("teacherUsername").textContent = user.username;

  // Sidebar navigation switching
  document.querySelectorAll(".nav-item[data-section]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const sec = btn.dataset.section;
      document.querySelectorAll(".dash-section").forEach((s) => (s.style.display = "none"));
      document.getElementById(`sec-${sec}`).style.display = "block";
      document.getElementById("pageTitle").textContent = `Teacher Dashboard · ${btn.textContent}`;
    });
  });

  // Sorting headers
  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const field = th.dataset.sort;
      if (sortField === field) sortAsc = !sortAsc;
      else { sortField = field; sortAsc = true; }
      renderStudentsTable();
    });
  });

  document.getElementById("studentSearch").addEventListener("input", renderStudentsTable);
  document.getElementById("cancelEditBtn").addEventListener("click", resetStudentForm);
  document.getElementById("remarkStudent").addEventListener("change", loadRemarks);
  document.getElementById("semStudentSelect").addEventListener("change", () => {
    selectedTeacherSemFilter = "all";
    loadSelectedStudentSemesters();
  });
  document.getElementById("closeProfileViewerBtn").addEventListener("click", () => {
    document.getElementById("studentProfileModalCard").style.display = "none";
  });

  // Inline password reset buttons
  document.getElementById("cancelResetBtn").addEventListener("click", () => {
    pendingResetId = null;
    document.getElementById("resetPasswordPanel").style.display = "none";
  });
  document.getElementById("confirmResetBtn").addEventListener("click", async () => {
    if (!pendingResetId) return;
    const newPassword = document.getElementById("resetNewPasswordInput").value;
    if (!newPassword || newPassword.length < 6) {
      return showBanner("error", "New password must be at least 6 characters.");
    }
    const res = await fetch(`/api/teacher/students/${pendingResetId}/password`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newPassword })
    });
    const data = await res.json();
    if (!res.ok) return showBanner("error", data.error);
    document.getElementById("resetPasswordPanel").style.display = "none";
    pendingResetId = null;
    showBanner("success", data.message);
    loadDashboard();
  });

  // Inline delete confirmation buttons
  document.getElementById("cancelDeleteBtn").addEventListener("click", () => {
    pendingDeleteId = null;
    document.getElementById("deleteConfirmPanel").style.display = "none";
  });
  document.getElementById("confirmDeleteBtn").addEventListener("click", async () => {
    if (!pendingDeleteId) return;
    const res = await fetch(`/api/teacher/students/${pendingDeleteId}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) return showBanner("error", data.error);
    document.getElementById("deleteConfirmPanel").style.display = "none";
    document.getElementById("studentProfileModalCard").style.display = "none";
    pendingDeleteId = null;
    showBanner("success", data.message);
    loadDashboard();
  });

  // Create / Update Student form handler
  document.getElementById("studentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("editStudentId").value;
    const name = document.getElementById("stuName").value.trim();
    const rollNumber = document.getElementById("stuRoll").value.trim();
    const className = document.getElementById("stuClass").value.trim();

    if (!name || !rollNumber || !className) {
      return showBanner("error", "Name, USN / roll number, and branch are required.");
    }

    if (editId) {
      const res = await fetch(`/api/teacher/students/${editId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, rollNumber, className })
      });
      const data = await res.json();
      if (!res.ok) return showBanner("error", data.error);
      showBanner("success", "Student profile updated.");
      resetStudentForm();
      loadDashboard();
    } else {
      const username = document.getElementById("stuUsername").value.trim();
      const password = document.getElementById("stuPassword").value;
      if (!username || password.length < 6) {
        return showBanner("error", "Username is required and password must be at least 6 characters.");
      }
      const res = await fetch("/api/teacher/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, rollNumber, className, username, password })
      });
      const data = await res.json();
      if (!res.ok) return showBanner("error", data.error);
      showBanner("success", `Student account created for ${name}.`);
      resetStudentForm();
      loadDashboard();
    }
  });

  // Subject form handler
  document.getElementById("subjectForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = document.getElementById("subCode").value.trim();
    const name = document.getElementById("subName").value.trim();
    if (!code || !name) {
      return showBanner("error", "Subject code and name are required.");
    }
    const res = await fetch("/api/teacher/subjects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, name })
    });
    const data = await res.json();
    if (!res.ok) return showBanner("error", data.error);
    document.getElementById("subjectForm").reset();
    showBanner("success", `Subject ${data.code} added to your curriculum.`);
    loadDashboard();
  });

  // Marks form handler
  document.getElementById("marksForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const studentId = document.getElementById("marksStudent").value;
    const subjectId = document.getElementById("marksSubject").value;
    const examType = document.getElementById("marksExam").value;
    const marksObtained = Number(document.getElementById("marksObtained").value);

    if (!studentId || !subjectId) {
      return showBanner("error", "Please select a student and subject.");
    }
    if (Number.isNaN(marksObtained) || marksObtained < 0 || marksObtained > 100) {
      return showBanner("error", "Marks obtained must be between 0 and 100.");
    }
    const res = await fetch("/api/teacher/marks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, subjectId, examType, marksObtained, maxMarks: 100 })
    });
    const data = await res.json();
    if (!res.ok) return showBanner("error", data.error);
    showBanner("success", data.message);
    loadDashboard();
  });

  // Attendance form handler
  document.getElementById("attendanceForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const studentId = document.getElementById("attStudent").value;
    const subjectId = document.getElementById("attSubject").value;
    const percentage = Number(document.getElementById("attPercent").value);

    if (!studentId || !subjectId) {
      return showBanner("error", "Please select a student and subject.");
    }
    if (Number.isNaN(percentage) || percentage < 0 || percentage > 100) {
      return showBanner("error", "Attendance percentage must be between 0 and 100.");
    }
    const res = await fetch("/api/teacher/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, subjectId, percentage })
    });
    const data = await res.json();
    if (!res.ok) return showBanner("error", data.error);
    showBanner("success", data.message);
    loadDashboard();
  });

  // Semester record form handler
  document.getElementById("semesterRecordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const studentId = document.getElementById("semStudentSelect").value;
    const semester = Number(document.getElementById("semNumber").value);
    const subjectCode = document.getElementById("semSubCode").value.trim();
    const subjectName = document.getElementById("semSubName").value.trim();
    const credits = Number(document.getElementById("semCredits").value);
    const marks = Number(document.getElementById("semMarks").value);

    if (!studentId) return showBanner("error", "Please select a student.");
    const res = await fetch("/api/teacher/semester-records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, semester, subjectCode, subjectName, credits, marks })
    });
    const data = await res.json();
    if (!res.ok) return showBanner("error", data.error || "Could not save semester record.");
    activeTranscript = data;
    document.getElementById("semSubCode").value = "";
    document.getElementById("semSubName").value = "";
    document.getElementById("semMarks").value = "";
    showBanner("success", `Saved Semester ${semester} subject ${subjectCode.toUpperCase()}.`);
    renderTeacherSemesters();
  });

  // Remark form handler
  document.getElementById("remarkForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const studentId = document.getElementById("remarkStudent").value;
    const message = document.getElementById("remarkText").value.trim();
    if (!studentId) return showBanner("error", "Please select a student.");
    if (!message) {
      return showBanner("error", "Remark text cannot be empty.");
    }
    const res = await fetch("/api/teacher/remarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, message })
    });
    const data = await res.json();
    if (!res.ok) return showBanner("error", data.error);
    document.getElementById("remarkText").value = "";
    showBanner("success", "Remark posted successfully.");
    loadRemarks();
  });

  // Interactive Calculator Listeners
  document.getElementById("tCalcAddRowBtn").addEventListener("click", () => {
    teacherCalcRows.push({ id: nextCalcRowId++, name: `Subject ${nextCalcRowId - 1}`, credits: 3, marks: 75 });
    renderTeacherCalculator();
  });
  document.getElementById("tPrevCgpa").addEventListener("input", updateTeacherCalcOutputs);
  document.getElementById("tPrevCredits").addEventListener("input", updateTeacherCalcOutputs);

  renderTeacherCalculator();
  loadDashboard();
});
