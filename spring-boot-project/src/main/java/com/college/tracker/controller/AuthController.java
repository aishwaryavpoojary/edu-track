package com.college.tracker.controller;

import com.college.tracker.model.Role;
import com.college.tracker.model.User;
import com.college.tracker.repository.UserRepository;
import com.college.tracker.service.TeacherService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * REST controller handling Teacher and Student login verification,
 * Teacher account registration, bootstrap setup status, and current-session lookup.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final TeacherService teacherService;

    /**
     * Injects AuthenticationManager, UserRepository, PasswordEncoder, and TeacherService.
     */
    public AuthController(
            AuthenticationManager authenticationManager,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            TeacherService teacherService) {
        this.authenticationManager = authenticationManager;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.teacherService = teacherService;
    }

    /**
     * Checks whether any teacher account exists yet so the teacher portal can guide first-time setup.
     *
     * @return JSON containing needsTeacherSetup boolean
     */
    @GetMapping("/bootstrap-status")
    public ResponseEntity<?> bootstrapStatus() {
        boolean needsSetup = userRepository.countByRole(Role.TEACHER) == 0;
        return ResponseEntity.ok(Map.of("needsTeacherSetup", needsSetup));
    }

    /**
     * Registers a new Teacher account with a custom username and BCrypt-hashed password,
     * seeds starter subjects isolated to that teacher, and opens an authenticated session.
     *
     * @param body JSON map containing username and password
     * @param request HTTP servlet request used to persist the authenticated session
     * @return 201 Created with teacher session info or 400/409 validation error
     */
    @PostMapping("/register-teacher")
    public ResponseEntity<?> registerTeacher(@RequestBody Map<String, String> body, HttpServletRequest request) {
        String username = body.getOrDefault("username", "").trim();
        String password = body.getOrDefault("password", "");

        if (username.length() < 3) {
            return ResponseEntity.badRequest()
                .body(Map.of("error", "Teacher username must be at least 3 characters."));
        }
        if (!username.matches("^[A-Za-z0-9_.-]+$")) {
            return ResponseEntity.badRequest()
                .body(Map.of("error", "Username may only contain letters, numbers, dots, underscores, or hyphens."));
        }
        if (password.length() < 6) {
            return ResponseEntity.badRequest()
                .body(Map.of("error", "Password must be at least 6 characters."));
        }
        if (userRepository.existsByUsername(username)) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("error", "Username '" + username + "' is already taken. Please choose another or Sign In."));
        }

        User teacher = userRepository.save(new User(username, passwordEncoder.encode(password), Role.TEACHER));
        teacherService.seedStarterSubjectsForTeacher(teacher);

        Authentication auth = authenticationManager.authenticate(
            new UsernamePasswordAuthenticationToken(username, password)
        );
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(auth);
        SecurityContextHolder.setContext(context);

        HttpSession session = request.getSession(true);
        session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
            "username", teacher.getUsername(),
            "role", teacher.getRole().name(),
            "redirectUrl", "/teacher-dashboard.html"
        ));
    }

    /**
     * Authenticates a user against BCrypt-hashed credentials and ensures they log in
     * through the portal matching their expected role (TEACHER or STUDENT).
     *
     * @param body JSON map containing username, password, and expectedRole
     * @param request HTTP servlet request used to bind the authenticated session
     * @return 200 OK with user details or 401/403 error message
     */
    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> body, HttpServletRequest request) {
        String username = body.getOrDefault("username", "").trim();
        String password = body.getOrDefault("password", "");
        String expectedRoleStr = body.getOrDefault("expectedRole", "").trim().toUpperCase();

        if (username.isEmpty() || password.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Username and password are required."));
        }

        try {
            Authentication auth = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(username, password)
            );

            User user = userRepository.findByUsername(username).orElseThrow();
            if (!expectedRoleStr.isEmpty() && !user.getRole().name().equals(expectedRoleStr)) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(
                    Map.of("error", "Access Denied: This login page is only for " + expectedRoleStr + " accounts.")
                );
            }

            SecurityContext context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(auth);
            SecurityContextHolder.setContext(context);

            HttpSession session = request.getSession(true);
            session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);

            String redirectUrl = user.getRole() == Role.TEACHER
                ? "/teacher-dashboard.html"
                : "/student-dashboard.html";

            return ResponseEntity.ok(Map.of(
                "username", user.getUsername(),
                "role", user.getRole().name(),
                "redirectUrl", redirectUrl
            ));
        } catch (BadCredentialsException ex) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("error", "Invalid username or password."));
        }
    }

    /**
     * Returns the currently logged-in user's username and role, or 401 if not logged in.
     *
     * @param authentication active Spring Security Authentication
     * @return user info JSON
     */
    @GetMapping("/me")
    public ResponseEntity<?> currentUser(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()
                || "anonymousUser".equals(authentication.getPrincipal())) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("authenticated", false));
        }

        User user = userRepository.findByUsername(authentication.getName()).orElse(null);
        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("authenticated", false));
        }

        return ResponseEntity.ok(Map.of(
            "authenticated", true,
            "username", user.getUsername(),
            "role", user.getRole().name()
        ));
    }
}
