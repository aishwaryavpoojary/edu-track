/**
 * Shared frontend utilities for session verification, logout, HTML escaping,
 * avatar rendering, and 10-point SGPA / CGPA calculation helpers.
 */

/**
 * Escapes unsafe HTML characters before rendering dynamic strings in the DOM.
 *
 * @param {string} str raw string
 * @returns {string} escaped string
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Builds inner HTML for a student avatar (uploaded photo or initials).
 *
 * @param {string|null} photoUrl data URL or null
 * @param {string} name student full name
 * @returns {string} HTML string
 */
function renderAvatarContent(photoUrl, name) {
  if (photoUrl) {
    return `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(name)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" />`;
  }
  const initial = (name || "?").trim().charAt(0).toUpperCase() || "?";
  return escapeHtml(initial);
}

/**
 * Converts percentage marks (0-100) into 10-point GPA letter grade and grade point.
 *
 * @param {number} marks score between 0 and 100
 * @returns {{grade: string, gradePoint: number}} GPA info
 */
function marksToGpaScale(marks) {
  const m = Number(marks) || 0;
  if (m >= 90) return { grade: "O", gradePoint: 10 };
  if (m >= 80) return { grade: "A+", gradePoint: 9 };
  if (m >= 70) return { grade: "A", gradePoint: 8 };
  if (m >= 60) return { grade: "B+", gradePoint: 7 };
  if (m >= 55) return { grade: "B", gradePoint: 6 };
  if (m >= 50) return { grade: "C", gradePoint: 5 };
  if (m >= 40) return { grade: "P", gradePoint: 4 };
  return { grade: "F", gradePoint: 0 };
}

/**
 * Computes SGPA from an array of { credits, marks } calculator rows.
 *
 * @param {Array<{credits: number, marks: number}>} rows calculator rows
 * @returns {{sgpa: number, totalCredits: number}} calculated SGPA and credits
 */
function computeCalculatorSgpa(rows) {
  let totalCredits = 0;
  let totalPoints = 0;
  for (const r of rows) {
    const cr = Number(r.credits) || 0;
    if (cr <= 0) continue;
    const { gradePoint } = marksToGpaScale(r.marks);
    totalCredits += cr;
    totalPoints += cr * gradePoint;
  }
  const sgpa = totalCredits > 0 ? Math.round((totalPoints / totalCredits) * 100) / 100 : 0;
  return { sgpa, totalCredits };
}

/**
 * Computes projected CGPA combining previous CGPA/credits with current semester SGPA/credits.
 */
function computeProjectedCgpa(prevCgpa, prevCredits, currentSgpa, currentCredits) {
  const pc = Math.max(0, Number(prevCgpa) || 0);
  const pcr = Math.max(0, Number(prevCredits) || 0);
  const totalCr = pcr + currentCredits;
  if (totalCr <= 0) return 0;
  return Math.round(((pc * pcr + currentSgpa * currentCredits) / totalCr) * 100) / 100;
}

/**
 * Logs out the current user via /api/auth/logout and redirects to the landing page.
 */
async function logoutUser() {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } finally {
    window.location.href = "/index.html";
  }
}

/**
 * Verifies the logged-in user matches the required role for the current page.
 * Redirects to /access-denied.html if role mismatches, or /index.html if unauthenticated.
 *
 * @param {string} requiredRole "TEACHER" or "STUDENT"
 * @returns {Promise<object|null>} user info object or null
 */
async function enforcePageRole(requiredRole) {
  const res = await fetch("/api/auth/me");
  if (!res.ok) {
    window.location.href = "/index.html";
    return null;
  }
  const user = await res.json();
  if (user.role !== requiredRole) {
    window.location.href = "/access-denied.html";
    return null;
  }
  return user;
}

document.addEventListener("DOMContentLoaded", () => {
  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", logoutUser);
  }
});
