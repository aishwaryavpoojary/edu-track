package com.college.tracker.controller;

import com.college.tracker.service.StudentService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * REST API controller for logged-in Students:
 * read-only academic records, semester SGPA/CGPA transcript, and self-service profile photo/password updates.
 * Uses the authenticated username from Spring Security so a student can never access another student's data.
 */
@RestController
@RequestMapping("/api/student")
public class StudentController {

    private final StudentService studentService;

    /**
     * Injects StudentService.
     *
     * @param studentService service handling student profile, semester, and self-service updates
     */
    public StudentController(StudentService studentService) {
        this.studentService = studentService;
    }

    /**
     * Returns the logged-in student's profile, marks across all exams, attendance,
     * class rank within their teacher's class, weak-subject alerts, and teacher remarks.
     *
     * @param authentication active Spring Security Authentication
     * @return student academic profile JSON
     */
    @GetMapping("/profile")
    public ResponseEntity<?> getMyProfile(Authentication authentication) {
        return ResponseEntity.ok(studentService.getMyAcademicProfile(authentication.getName()));
    }

    /**
     * Returns all semester records, SGPA per semester, and cumulative CGPA for the logged-in student.
     *
     * @param authentication active Spring Security Authentication
     * @return semester transcript JSON
     */
    @GetMapping("/semesters")
    public ResponseEntity<?> getMySemesters(Authentication authentication) {
        return ResponseEntity.ok(studentService.getMySemesters(authentication.getName()));
    }

    /**
     * Updates or removes the logged-in student's profile photo.
     *
     * @param body JSON map containing photoUrl (base64 data URL or empty string to remove)
     * @param authentication active Spring Security Authentication
     * @return updated photoUrl and confirmation message
     */
    @PutMapping("/photo")
    public ResponseEntity<?> updateMyPhoto(@RequestBody Map<String, String> body, Authentication authentication) {
        try {
            return ResponseEntity.ok(studentService.updateMyPhoto(authentication.getName(), body.get("photoUrl")));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Allows the logged-in student to change their own password after verifying the current password.
     *
     * @param body JSON map containing currentPassword and newPassword
     * @param authentication active Spring Security Authentication
     * @return confirmation JSON or 400 validation error
     */
    @PutMapping("/password")
    public ResponseEntity<?> changeMyPassword(@RequestBody Map<String, String> body, Authentication authentication) {
        try {
            studentService.changeMyPassword(
                authentication.getName(),
                body.get("currentPassword"),
                body.get("newPassword")
            );
            return ResponseEntity.ok(Map.of("message", "Password updated successfully."));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }
}
