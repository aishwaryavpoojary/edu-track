package com.college.tracker.service;

import com.college.tracker.model.*;
import com.college.tracker.repository.*;
import jakarta.transaction.Transactional;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * Business logic for Teacher (Admin) operations:
 * teacher-scoped dashboard KPIs, student CRUD, password visibility/resets,
 * marks, attendance, subjects, remarks, and semester SGPA/CGPA records.
 */
@Service
public class TeacherService {

    private final UserRepository userRepository;
    private final StudentRepository studentRepository;
    private final SubjectRepository subjectRepository;
    private final MarkRepository markRepository;
    private final AttendanceRepository attendanceRepository;
    private final RemarkRepository remarkRepository;
    private final SemesterRecordRepository semesterRecordRepository;
    private final AcademicCalculationService calcService;
    private final PasswordEncoder passwordEncoder;
    private final PasswordVaultService passwordVaultService;

    /**
     * Injects repositories, calculation service, password encoder, and password vault.
     */
    public TeacherService(
            UserRepository userRepository,
            StudentRepository studentRepository,
            SubjectRepository subjectRepository,
            MarkRepository markRepository,
            AttendanceRepository attendanceRepository,
            RemarkRepository remarkRepository,
            SemesterRecordRepository semesterRecordRepository,
            AcademicCalculationService calcService,
            PasswordEncoder passwordEncoder,
            PasswordVaultService passwordVaultService) {
        this.userRepository = userRepository;
        this.studentRepository = studentRepository;
        this.subjectRepository = subjectRepository;
        this.markRepository = markRepository;
        this.attendanceRepository = attendanceRepository;
        this.remarkRepository = remarkRepository;
        this.semesterRecordRepository = semesterRecordRepository;
        this.calcService = calcService;
        this.passwordEncoder = passwordEncoder;
        this.passwordVaultService = passwordVaultService;
    }

    /**
     * Resolves the authenticated teacher User record.
     */
    private User requireTeacher(String teacherUsername) {
        return userRepository.findByUsername(teacherUsername)
            .filter(u -> u.getRole() == Role.TEACHER)
            .orElseThrow(() -> new IllegalArgumentException("Teacher account not found."));
    }

    /**
     * Ensures a newly registered teacher has starter subjects in their curriculum.
     *
     * @param teacher owning teacher User
     */
    @Transactional
    public void seedStarterSubjectsForTeacher(User teacher) {
        if (subjectRepository.findByTeacherUserIdOrderByIdAsc(teacher.getId()).isEmpty()) {
            subjectRepository.saveAll(List.of(
                new Subject(teacher, "CS301", "Data Structures"),
                new Subject(teacher, "CS302", "Database Management Systems"),
                new Subject(teacher, "CS303", "Operating Systems"),
                new Subject(teacher, "CS304", "Computer Networks"),
                new Subject(teacher, "CS305", "Software Engineering")
            ));
        }
    }

    /**
     * Builds the Teacher Dashboard overview strictly for students and subjects created by this teacher.
     *
     * @param teacherUsername logged-in teacher's username
     * @return dashboard summary map
     */
    public Map<String, Object> getDashboardData(String teacherUsername) {
        User teacher = requireTeacher(teacherUsername);
        seedStarterSubjectsForTeacher(teacher);

        List<Student> students = studentRepository.findByTeacherUserIdOrderByRollNumberAsc(teacher.getId());
        List<Map<String, Object>> summaries = new ArrayList<>();
        for (Student s : students) {
            Map<String, Object> summary = calcService.buildStudentSummary(s);
            summary.put("visiblePassword", passwordVaultService.decrypt(s.getPasswordEnc()));
            summaries.add(summary);
        }

        double sumPct = 0;
        int scoredCount = 0;
        Map<String, Object> topPerformer = null;
        List<Map<String, Object>> attentionList = new ArrayList<>();

        for (Map<String, Object> item : summaries) {
            double totalMax = (Double) item.get("totalMax");
            double pct = (Double) item.get("overallPercentage");
            if (totalMax > 0) {
                sumPct += pct;
                scoredCount++;
                if (topPerformer == null || pct > (Double) topPerformer.get("overallPercentage")) {
                    topPerformer = item;
                }
            }
            if ((Boolean) item.get("needsAttention")) {
                attentionList.add(item);
            }
        }

        List<Map<String, Object>> subjectDtos = new ArrayList<>();
        for (Subject sub : subjectRepository.findByTeacherUserIdOrderByIdAsc(teacher.getId())) {
            subjectDtos.add(Map.of("id", sub.getId(), "code", sub.getCode(), "name", sub.getName()));
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("totalStudents", students.size());
        response.put("classAverage", scoredCount > 0 ? calcService.round2(sumPct / scoredCount) : 0.0);
        response.put("topPerformer", topPerformer);
        response.put("attentionCount", attentionList.size());
        response.put("studentsNeedingAttention", attentionList);
        response.put("students", summaries);
        response.put("subjects", subjectDtos);
        return response;
    }

    /**
     * Creates a new student profile owned by the logged-in teacher, along with BCrypt-hashed credentials
     * and an encrypted copy of the password so the teacher can view it in their console.
     */
    @Transactional
    public Map<String, Object> createStudent(
            String teacherUsername, String name, String rollNumber, String className, String username, String rawPassword) {
        User teacher = requireTeacher(teacherUsername);
        if (name == null || name.isBlank() || rollNumber == null || rollNumber.isBlank()
                || className == null || className.isBlank() || username == null || username.isBlank()
                || rawPassword == null || rawPassword.length() < 6) {
            throw new IllegalArgumentException("All fields are required and password must be at least 6 characters.");
        }
        if (userRepository.existsByUsername(username.trim())) {
            throw new IllegalArgumentException("Username '" + username.trim() + "' is already taken.");
        }
        if (studentRepository.existsByTeacherUserIdAndRollNumber(teacher.getId(), rollNumber.trim())) {
            throw new IllegalArgumentException("USN '" + rollNumber.trim() + "' already exists in your class.");
        }

        User studentUser = new User(username.trim(), passwordEncoder.encode(rawPassword), Role.STUDENT);
        Student student = new Student(name.trim(), rollNumber.trim(), className.trim(), studentUser, teacher);
        student.setPasswordEnc(passwordVaultService.encrypt(rawPassword));
        Student saved = studentRepository.save(student);

        Map<String, Object> summary = calcService.buildStudentSummary(saved);
        summary.put("visiblePassword", rawPassword);
        return summary;
    }

    /**
     * Updates an existing student owned by the logged-in teacher.
     */
    @Transactional
    public Map<String, Object> updateStudent(
            String teacherUsername, Long id, String name, String rollNumber, String className) {
        User teacher = requireTeacher(teacherUsername);
        Student student = studentRepository.findByIdAndTeacherUserId(id, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Student not found in your class."));
        if (name == null || name.isBlank() || rollNumber == null || rollNumber.isBlank() || className == null || className.isBlank()) {
            throw new IllegalArgumentException("Name, USN, and branch are required.");
        }
        if (!student.getRollNumber().equals(rollNumber.trim())
                && studentRepository.existsByTeacherUserIdAndRollNumber(teacher.getId(), rollNumber.trim())) {
            throw new IllegalArgumentException("USN '" + rollNumber.trim() + "' is already assigned in your class.");
        }
        student.setName(name.trim());
        student.setRollNumber(rollNumber.trim());
        student.setClassName(className.trim());
        return calcService.buildStudentSummary(studentRepository.save(student));
    }

    /**
     * Resets a student's login password (updates BCrypt hash and teacher-visible encrypted password).
     */
    @Transactional
    public void resetStudentPassword(String teacherUsername, Long id, String newPassword) {
        User teacher = requireTeacher(teacherUsername);
        if (newPassword == null || newPassword.length() < 6) {
            throw new IllegalArgumentException("Password must be at least 6 characters.");
        }
        Student student = studentRepository.findByIdAndTeacherUserId(id, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Student not found in your class."));
        User user = student.getUser();
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);
        student.setPasswordEnc(passwordVaultService.encrypt(newPassword));
        studentRepository.save(student);
    }

    /**
     * Deletes a student owned by the logged-in teacher along with all academic records.
     */
    @Transactional
    public void deleteStudent(String teacherUsername, Long id) {
        User teacher = requireTeacher(teacherUsername);
        Student student = studentRepository.findByIdAndTeacherUserId(id, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Student not found in your class."));
        markRepository.deleteByStudentId(student.getId());
        attendanceRepository.deleteByStudentId(student.getId());
        remarkRepository.deleteByStudentId(student.getId());
        semesterRecordRepository.deleteByStudentId(student.getId());
        studentRepository.delete(student);
    }

    /**
     * Saves or updates exam marks for a student and subject owned by this teacher.
     */
    @Transactional
    public void saveMark(String teacherUsername, Long studentId, Long subjectId, ExamType examType, Double marksObtained, Double maxMarks) {
        User teacher = requireTeacher(teacherUsername);
        if (marksObtained == null || maxMarks == null || maxMarks <= 0 || marksObtained < 0 || marksObtained > maxMarks) {
            throw new IllegalArgumentException("Marks obtained must be between 0 and max marks.");
        }
        Student student = studentRepository.findByIdAndTeacherUserId(studentId, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Student not found in your class."));
        Subject subject = subjectRepository.findByIdAndTeacherUserId(subjectId, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Subject not found in your curriculum."));

        Mark mark = markRepository.findByStudentIdAndSubjectIdAndExamType(studentId, subjectId, examType)
            .orElse(new Mark(student, subject, examType, marksObtained, maxMarks));
        mark.setMarksObtained(marksObtained);
        mark.setMaxMarks(maxMarks);
        markRepository.save(mark);
    }

    /**
     * Saves or updates attendance percentage for a student and subject owned by this teacher.
     */
    @Transactional
    public void saveAttendance(String teacherUsername, Long studentId, Long subjectId, Double percentage) {
        User teacher = requireTeacher(teacherUsername);
        if (percentage == null || percentage < 0 || percentage > 100) {
            throw new IllegalArgumentException("Attendance percentage must be between 0 and 100.");
        }
        Student student = studentRepository.findByIdAndTeacherUserId(studentId, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Student not found in your class."));
        Subject subject = subjectRepository.findByIdAndTeacherUserId(subjectId, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Subject not found in your curriculum."));

        Attendance att = attendanceRepository.findByStudentIdAndSubjectId(studentId, subjectId)
            .orElse(new Attendance(student, subject, percentage));
        att.setPercentage(percentage);
        attendanceRepository.save(att);
    }

    /**
     * Adds a teacher remark for a student owned by this teacher.
     */
    @Transactional
    public Map<String, Object> addRemark(String teacherUsername, Long studentId, String message) {
        User teacher = requireTeacher(teacherUsername);
        if (message == null || message.isBlank()) {
            throw new IllegalArgumentException("Remark message cannot be empty.");
        }
        Student student = studentRepository.findByIdAndTeacherUserId(studentId, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Student not found in your class."));
        Remark saved = remarkRepository.save(new Remark(student, message.trim(), teacher.getUsername()));
        return Map.of(
            "id", saved.getId(),
            "studentId", student.getId(),
            "message", saved.getMessage(),
            "authorName", saved.getAuthorName(),
            "createdAt", saved.getCreatedAt().toString()
        );
    }

    /**
     * Returns remarks for a student owned by this teacher.
     */
    public List<Map<String, Object>> getRemarksForStudent(String teacherUsername, Long studentId) {
        User teacher = requireTeacher(teacherUsername);
        studentRepository.findByIdAndTeacherUserId(studentId, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Student not found in your class."));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Remark r : remarkRepository.findByStudentIdOrderByCreatedAtDesc(studentId)) {
            out.add(Map.of(
                "id", r.getId(),
                "studentId", studentId,
                "message", r.getMessage(),
                "authorName", r.getAuthorName(),
                "createdAt", r.getCreatedAt().toString()
            ));
        }
        return out;
    }

    /**
     * Deletes a remark only if its student belongs to the logged-in teacher.
     */
    @Transactional
    public void deleteRemark(String teacherUsername, Long remarkId) {
        User teacher = requireTeacher(teacherUsername);
        Remark remark = remarkRepository.findById(remarkId)
            .orElseThrow(() -> new IllegalArgumentException("Remark not found."));
        if (!remark.getStudent().getTeacherUser().getId().equals(teacher.getId())) {
            throw new IllegalArgumentException("Remark does not belong to your class.");
        }
        remarkRepository.delete(remark);
    }

    /**
     * Adds a subject to the logged-in teacher's curriculum.
     */
    @Transactional
    public Map<String, Object> addSubject(String teacherUsername, String code, String name) {
        User teacher = requireTeacher(teacherUsername);
        if (code == null || code.isBlank() || name == null || name.isBlank()) {
            throw new IllegalArgumentException("Subject code and name are required.");
        }
        String normalizedCode = code.trim().toUpperCase();
        if (subjectRepository.existsByTeacherUserIdAndCode(teacher.getId(), normalizedCode)) {
            throw new IllegalArgumentException("Subject code already exists in your curriculum.");
        }
        Subject saved = subjectRepository.save(new Subject(teacher, normalizedCode, name.trim()));
        return Map.of("id", saved.getId(), "code", saved.getCode(), "name", saved.getName());
    }

    /**
     * Deletes a subject owned by the logged-in teacher along with its marks and attendance.
     */
    @Transactional
    public void deleteSubject(String teacherUsername, Long subjectId) {
        User teacher = requireTeacher(teacherUsername);
        Subject subject = subjectRepository.findByIdAndTeacherUserId(subjectId, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Subject not found in your curriculum."));
        markRepository.deleteBySubjectId(subject.getId());
        attendanceRepository.deleteBySubjectId(subject.getId());
        subjectRepository.delete(subject);
    }

    /**
     * Returns all semester records and SGPA/CGPA calculations for a student owned by this teacher.
     */
    public Map<String, Object> getStudentSemesters(String teacherUsername, Long studentId) {
        User teacher = requireTeacher(teacherUsername);
        Student student = studentRepository.findByIdAndTeacherUserId(studentId, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Student not found in your class."));
        return calcService.buildSemesterTranscript(student);
    }

    /**
     * Adds or updates a semester subject entry for a student owned by this teacher.
     */
    @Transactional
    public Map<String, Object> saveSemesterRecord(
            String teacherUsername, Long studentId, Integer semester, String subjectCode, String subjectName, Double credits, Double marks) {
        User teacher = requireTeacher(teacherUsername);
        Student student = studentRepository.findByIdAndTeacherUserId(studentId, teacher.getId())
            .orElseThrow(() -> new IllegalArgumentException("Student not found in your class."));

        if (semester == null || semester < 1 || semester > 12) {
            throw new IllegalArgumentException("Semester must be between 1 and 12.");
        }
        if (subjectCode == null || subjectCode.isBlank() || subjectName == null || subjectName.isBlank()) {
            throw new IllegalArgumentException("Subject code and subject name are required.");
        }
        if (credits == null || credits <= 0 || credits > 20) {
            throw new IllegalArgumentException("Credits must be between 0.5 and 20.");
        }
        if (marks == null || marks < 0 || marks > 100) {
            throw new IllegalArgumentException("Marks must be between 0 and 100.");
        }

        String code = subjectCode.trim().toUpperCase();
        SemesterRecord rec = semesterRecordRepository
            .findByStudentIdAndSemesterAndSubjectCode(student.getId(), semester, code)
            .orElse(new SemesterRecord(student, semester, code, subjectName.trim(), credits, marks));
        rec.setSubjectName(subjectName.trim());
        rec.setCredits(credits);
        rec.setMarks(marks);
        semesterRecordRepository.save(rec);

        return calcService.buildSemesterTranscript(student);
    }

    /**
     * Deletes a semester record owned by this teacher's student and returns updated transcript.
     */
    @Transactional
    public Map<String, Object> deleteSemesterRecord(String teacherUsername, Long recordId) {
        User teacher = requireTeacher(teacherUsername);
        SemesterRecord rec = semesterRecordRepository.findById(recordId)
            .orElseThrow(() -> new IllegalArgumentException("Semester record not found."));
        Student student = rec.getStudent();
        if (!student.getTeacherUser().getId().equals(teacher.getId())) {
            throw new IllegalArgumentException("Semester record does not belong to your class.");
        }
        semesterRecordRepository.delete(rec);
        return calcService.buildSemesterTranscript(student);
    }
}
