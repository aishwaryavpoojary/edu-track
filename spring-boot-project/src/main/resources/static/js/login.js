/**
 * Handles Teacher (Sign In & Create Account) and Student login validation
 * and submission to /api/auth/login or /api/auth/register-teacher.
 */
document.addEventListener("DOMContentLoaded", async () => {
  const form = document.getElementById("loginForm");
  const errorBox = document.getElementById("loginError");
  if (!form) return;

  const expectedRole = form.dataset.role;
  let teacherMode = "signin";

  const tabSignIn = document.getElementById("tabSignIn");
  const tabCreate = document.getElementById("tabCreateAccount");
  const confirmGroup = document.getElementById("confirmPasswordGroup");
  const heading = document.getElementById("teacherAuthHeading");
  const subtitle = document.getElementById("teacherAuthSubtitle");
  const submitBtn = document.getElementById("teacherSubmitBtn");

  function setTeacherMode(mode) {
    teacherMode = mode;
    if (errorBox) errorBox.style.display = "none";
    if (!tabSignIn || !tabCreate) return;

    if (mode === "register") {
      tabSignIn.classList.remove("active");
      tabCreate.classList.add("active");
      confirmGroup.style.display = "block";
      heading.textContent = "Create Teacher Account";
      subtitle.textContent = "Create your own teacher username and password to manage your class.";
      submitBtn.textContent = "Create Account & Sign In";
    } else {
      tabCreate.classList.remove("active");
      tabSignIn.classList.add("active");
      confirmGroup.style.display = "none";
      heading.textContent = "Teacher Sign In";
      subtitle.textContent = "Sign in with your teacher username and password to access your own class.";
      submitBtn.textContent = "Sign In as Teacher";
    }
  }

  if (expectedRole === "TEACHER" && tabSignIn && tabCreate) {
    tabSignIn.addEventListener("click", () => setTeacherMode("signin"));
    tabCreate.addEventListener("click", () => setTeacherMode("register"));

    try {
      const statusRes = await fetch("/api/auth/bootstrap-status");
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        if (statusData.needsTeacherSetup) {
          setTeacherMode("register");
        }
      }
    } catch (_) {
      // Default to Sign In mode if status check is unavailable
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.style.display = "none";

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    if (!username || !password) {
      errorBox.textContent = "Please enter both username and password.";
      errorBox.style.display = "block";
      return;
    }

    if (expectedRole === "TEACHER" && teacherMode === "register") {
      const confirmPass = document.getElementById("confirmPassword").value;
      if (username.length < 3) {
        errorBox.textContent = "Teacher username must be at least 3 characters.";
        errorBox.style.display = "block";
        return;
      }
      if (password.length < 6) {
        errorBox.textContent = "Password must be at least 6 characters.";
        errorBox.style.display = "block";
        return;
      }
      if (password !== confirmPass) {
        errorBox.textContent = "Passwords do not match.";
        errorBox.style.display = "block";
        return;
      }

      try {
        const response = await fetch("/api/auth/register-teacher", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password })
        });
        const data = await response.json();
        if (!response.ok) {
          errorBox.textContent = data.error || "Could not create teacher account.";
          errorBox.style.display = "block";
          return;
        }
        window.location.href = data.redirectUrl;
      } catch (err) {
        errorBox.textContent = "Network error. Ensure the Spring Boot server is running.";
        errorBox.style.display = "block";
      }
      return;
    }

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, expectedRole })
      });

      const data = await response.json();
      if (!response.ok) {
        errorBox.textContent = data.error || "Login failed.";
        errorBox.style.display = "block";
        return;
      }

      window.location.href = data.redirectUrl;
    } catch (err) {
      errorBox.textContent = "Network error. Ensure the Spring Boot server is running.";
      errorBox.style.display = "block";
    }
  });
});
