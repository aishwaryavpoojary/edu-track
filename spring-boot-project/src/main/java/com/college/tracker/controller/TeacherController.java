package com.college.tracker.controller;

import com.college.tracker.model.ExamType;
import com.college.tracker.service.TeacherService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * REST API controller for Teacher (Admin) operations.
 * Every endpoint scopes queries and mutations strictly to the authenticated teacher's username.
 */
@RestController
@RequestMapping("/api/teacher")
public class TeacherController {

    private final TeacherService teacherService;

    /**
     * Injects TeacherService.
     *
     * @param teacherService service handling teacher business logic
     */
    public TeacherController(TeacherService teacherService) {
        this.teacherService = teacherService;
    }

    /**
     * Returns Teacher Dashboard metrics, attention alerts, subjects, and student summaries
     * scoped to the authenticated teacher.
     *
     * @param auth current authenticated teacher
     * @return dashboard JSON payload
     */
    @GetMapping("/dashboard")
    public ResponseEntity<?> getDashboard(Authentication auth) {
        return ResponseEntity.ok(teacherService.getDashboardData(auth.getName()));
    }

    /**
     * Creates a new student record and login account owned by the authenticated teacher.
     *
     * @param body JSON containing name, rollNumber, className, username, password
     * @param auth current authenticated teacher
     * @return created student summary or 400 validation error
     */
    @PostMapping("/students")
    public ResponseEntity<?> createStudent(@RequestBody Map<String, String> body, Authentication auth) {
        try {
            return ResponseEntity.ok(teacherService.createStudent(
                auth.getName(),
                body.get("name"),
                body.get("rollNumber"),
                body.get("className"),
                body.get("username"),
                body.get("password")
            ));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Updates an existing student's profile details owned by the authenticated teacher.
     *
     * @param id student ID
     * @param body JSON containing name, rollNumber, className
     * @param auth current authenticated teacher
     * @return updated student summary
     */
    @PutMapping("/students/{id}")
    public ResponseEntity<?> updateStudent(@PathVariable Long id, @RequestBody Map<String, String> body, Authentication auth) {
        try {
            return ResponseEntity.ok(teacherService.updateStudent(
                auth.getName(), id, body.get("name"), body.get("rollNumber"), body.get("className")
            ));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Resets or changes a student's login password.
     *
     * @param id student ID
     * @param body JSON containing newPassword
     * @param auth current authenticated teacher
     * @return confirmation JSON
     */
    @PutMapping("/students/{id}/password")
    public ResponseEntity<?> resetPassword(@PathVariable Long id, @RequestBody Map<String, String> body, Authentication auth) {
        try {
            teacherService.resetStudentPassword(auth.getName(), id, body.get("newPassword"));
            return ResponseEntity.ok(Map.of("message", "Student password updated successfully."));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Deletes a student account and all associated academic data.
     *
     * @param id student ID
     * @param auth current authenticated teacher
     * @return confirmation JSON
     */
    @DeleteMapping("/students/{id}")
    public ResponseEntity<?> deleteStudent(@PathVariable Long id, Authentication auth) {
        try {
            teacherService.deleteStudent(auth.getName(), id);
            return ResponseEntity.ok(Map.of("message", "Student account deleted."));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Adds or updates marks for a student in a subject and exam type.
     *
     * @param body JSON containing studentId, subjectId, examType, marksObtained, maxMarks
     * @param auth current authenticated teacher
     * @return confirmation JSON
     */
    @PostMapping("/marks")
    public ResponseEntity<?> saveMark(@RequestBody Map<String, Object> body, Authentication auth) {
        try {
            Long studentId = Long.valueOf(body.get("studentId").toString());
            Long subjectId = Long.valueOf(body.get("subjectId").toString());
            ExamType examType = ExamType.valueOf(body.get("examType").toString());
            Double marksObtained = Double.valueOf(body.get("marksObtained").toString());
            Double maxMarks = body.get("maxMarks") != null ? Double.valueOf(body.get("maxMarks").toString()) : 100.0;

            teacherService.saveMark(auth.getName(), studentId, subjectId, examType, marksObtained, maxMarks);
            return ResponseEntity.ok(Map.of("message", "Marks saved successfully."));
        } catch (Exception ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Adds or updates attendance percentage for a student in a subject.
     *
     * @param body JSON containing studentId, subjectId, percentage
     * @param auth current authenticated teacher
     * @return confirmation JSON
     */
    @PostMapping("/attendance")
    public ResponseEntity<?> saveAttendance(@RequestBody Map<String, Object> body, Authentication auth) {
        try {
            Long studentId = Long.valueOf(body.get("studentId").toString());
            Long subjectId = Long.valueOf(body.get("subjectId").toString());
            Double percentage = Double.valueOf(body.get("percentage").toString());

            teacherService.saveAttendance(auth.getName(), studentId, subjectId, percentage);
            return ResponseEntity.ok(Map.of("message", "Attendance saved successfully."));
        } catch (Exception ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Retrieves all remarks for a specific student owned by this teacher.
     *
     * @param studentId student ID
     * @param auth current authenticated teacher
     * @return list of remarks
     */
    @GetMapping("/students/{studentId}/remarks")
    public ResponseEntity<?> getRemarks(@PathVariable Long studentId, Authentication auth) {
        try {
            return ResponseEntity.ok(teacherService.getRemarksForStudent(auth.getName(), studentId));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Adds a new remark for a student owned by this teacher.
     *
     * @param body JSON containing studentId and message
     * @param auth current authenticated teacher
     * @return saved Remark summary
     */
    @PostMapping("/remarks")
    public ResponseEntity<?> addRemark(@RequestBody Map<String, Object> body, Authentication auth) {
        try {
            Long studentId = Long.valueOf(body.get("studentId").toString());
            String message = body.get("message") != null ? body.get("message").toString() : "";
            return ResponseEntity.ok(teacherService.addRemark(auth.getName(), studentId, message));
        } catch (Exception ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Deletes a remark by ID.
     *
     * @param id remark ID
     * @param auth current authenticated teacher
     * @return confirmation JSON
     */
    @DeleteMapping("/remarks/{id}")
    public ResponseEntity<?> deleteRemark(@PathVariable Long id, Authentication auth) {
        try {
            teacherService.deleteRemark(auth.getName(), id);
            return ResponseEntity.ok(Map.of("message", "Remark deleted."));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Adds a new subject to the logged-in teacher's curriculum.
     *
     * @param body JSON containing code and name
     * @param auth current authenticated teacher
     * @return created Subject summary
     */
    @PostMapping("/subjects")
    public ResponseEntity<?> addSubject(@RequestBody Map<String, String> body, Authentication auth) {
        try {
            return ResponseEntity.ok(teacherService.addSubject(auth.getName(), body.get("code"), body.get("name")));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Deletes a subject owned by the logged-in teacher.
     *
     * @param id subject ID
     * @param auth current authenticated teacher
     * @return confirmation JSON
     */
    @DeleteMapping("/subjects/{id}")
    public ResponseEntity<?> deleteSubject(@PathVariable Long id, Authentication auth) {
        try {
            teacherService.deleteSubject(auth.getName(), id);
            return ResponseEntity.ok(Map.of("message", "Subject deleted."));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Retrieves all semester records, SGPA per semester, and cumulative CGPA for a student.
     *
     * @param studentId student ID
     * @param auth current authenticated teacher
     * @return semester transcript JSON
     */
    @GetMapping("/students/{studentId}/semesters")
    public ResponseEntity<?> getStudentSemesters(@PathVariable Long studentId, Authentication auth) {
        try {
            return ResponseEntity.ok(teacherService.getStudentSemesters(auth.getName(), studentId));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Adds or updates a semester subject record for a student and returns recalculated SGPA/CGPA.
     *
     * @param body JSON containing studentId, semester, subjectCode, subjectName, credits, marks
     * @param auth current authenticated teacher
     * @return updated semester transcript JSON
     */
    @PostMapping("/semester-records")
    public ResponseEntity<?> saveSemesterRecord(@RequestBody Map<String, Object> body, Authentication auth) {
        try {
            Long studentId = Long.valueOf(body.get("studentId").toString());
            Integer semester = Integer.valueOf(body.get("semester").toString());
            String subjectCode = body.get("subjectCode") != null ? body.get("subjectCode").toString() : "";
            String subjectName = body.get("subjectName") != null ? body.get("subjectName").toString() : "";
            Double credits = Double.valueOf(body.get("credits").toString());
            Double marks = Double.valueOf(body.get("marks").toString());

            return ResponseEntity.ok(
                teacherService.saveSemesterRecord(auth.getName(), studentId, semester, subjectCode, subjectName, credits, marks)
            );
        } catch (Exception ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Deletes a semester subject record and returns recalculated SGPA/CGPA.
     *
     * @param id semester record ID
     * @param auth current authenticated teacher
     * @return updated semester transcript JSON
     */
    @DeleteMapping("/semester-records/{id}")
    public ResponseEntity<?> deleteSemesterRecord(@PathVariable Long id, Authentication auth) {
        try {
            return ResponseEntity.ok(teacherService.deleteSemesterRecord(auth.getName(), id));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }
}
