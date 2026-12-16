package com.college.tracker.config;

import com.college.tracker.model.*;
import com.college.tracker.repository.*;
import com.college.tracker.service.PasswordVaultService;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Runs automatically when Spring Boot starts up.
 * Seeds the default teacher account (teacher / teacher123), teacher-scoped subjects,
 * sample student records (with encrypted viewable passwords), and sample multi-semester GPA records
 * if the database is empty.
 */
@Component
public class DataInitializer implements CommandLineRunner {

    private final UserRepository userRepository;
    private final StudentRepository studentRepository;
    private final SubjectRepository subjectRepository;
    private final MarkRepository markRepository;
    private final AttendanceRepository attendanceRepository;
    private final RemarkRepository remarkRepository;
    private final SemesterRecordRepository semesterRecordRepository;
    private final PasswordEncoder passwordEncoder;
    private final PasswordVaultService passwordVaultService;

    /**
     * Injects all repositories, BCrypt PasswordEncoder, and PasswordVaultService.
     */
    public DataInitializer(
            UserRepository userRepository,
            StudentRepository studentRepository,
            SubjectRepository subjectRepository,
            MarkRepository markRepository,
            AttendanceRepository attendanceRepository,
            RemarkRepository remarkRepository,
            SemesterRecordRepository semesterRecordRepository,
            PasswordEncoder passwordEncoder,
            PasswordVaultService passwordVaultService) {
        this.userRepository = userRepository;
        this.studentRepository = studentRepository;
        this.subjectRepository = subjectRepository;
        this.markRepository = markRepository;
        this.attendanceRepository = attendanceRepository;
        this.remarkRepository = remarkRepository;
        this.semesterRecordRepository = semesterRecordRepository;
        this.passwordEncoder = passwordEncoder;
        this.passwordVaultService = passwordVaultService;
    }

    /**
     * Executes on application startup to ensure a working default teacher and sample records exist.
     *
     * @param args startup arguments
     */
    @Override
    public void run(String... args) {
        // 1. Seed default teacher account if no teacher exists yet
        User teacherUser = userRepository.findByUsername("teacher").orElseGet(() -> {
            if (userRepository.countByRole(Role.TEACHER) == 0) {
                return userRepository.save(
                    new User("teacher", passwordEncoder.encode("teacher123"), Role.TEACHER)
                );
            }
            return null;
        });

        if (teacherUser == null) {
            return;
        }

        // 2. Seed core subjects for the default teacher if empty
        if (subjectRepository.findByTeacherUserIdOrderByIdAsc(teacherUser.getId()).isEmpty()) {
            subjectRepository.saveAll(List.of(
                new Subject(teacherUser, "CS301", "Data Structures"),
                new Subject(teacherUser, "CS302", "Database Management Systems"),
                new Subject(teacherUser, "CS303", "Operating Systems"),
                new Subject(teacherUser, "CS304", "Computer Networks"),
                new Subject(teacherUser, "CS305", "Software Engineering")
            ));
        }

        // 3. Seed sample students owned by the default teacher if no students exist yet
        if (studentRepository.count() == 0) {
            List<Subject> subjects = subjectRepository.findByTeacherUserIdOrderByIdAsc(teacherUser.getId());

            Student s1 = createSampleStudent("Aarav Sharma", "1RV22CS001", "Computer Science (CSE)", "aarav", "student123", teacherUser);
            Student s2 = createSampleStudent("Priya Nair", "1RV22CS002", "Computer Science (CSE)", "priya", "student123", teacherUser);
            Student s3 = createSampleStudent("Rohan Verma", "1RV22CS003", "Computer Science (CSE)", "rohan", "student123", teacherUser);

            seedMarksForStudent(s1, subjects, new double[]{88, 91, 86, 92, 95}, 92.0);
            seedMarksForStudent(s2, subjects, new double[]{74, 78, 72, 79, 84}, 85.0);
            seedMarksWithWeakSubjects(s3, subjects);

            remarkRepository.save(new Remark(s1, "Consistent top performer across all practical labs and unit tests.", "teacher"));
            remarkRepository.save(new Remark(s2, "Good progress in DBMS and Software Engineering. Keep practicing algorithm problems.", "teacher"));
            remarkRepository.save(new Remark(s3, "Needs immediate attention in Operating Systems and Computer Networks. Attend extra remedial sessions.", "teacher"));

            seedSemestersForStudent(s1, 86);
            seedSemestersForStudent(s2, 74);
            seedSemestersForStudent(s3, 52);
        }
    }

    /**
     * Helper to create and persist a Student along with their BCrypt-hashed User login
     * and encrypted teacher-viewable password.
     */
    private Student createSampleStudent(
            String name, String rollNo, String className, String username, String rawPassword, User teacherUser) {
        User user = new User(username, passwordEncoder.encode(rawPassword), Role.STUDENT);
        Student student = new Student(name, rollNo, className, user, teacherUser);
        student.setPasswordEnc(passwordVaultService.encrypt(rawPassword));
        return studentRepository.save(student);
    }

    /**
     * Helper to populate uniform marks and attendance across subjects for a sample student.
     */
    private void seedMarksForStudent(Student student, List<Subject> subjects, double[] examScores, double attendancePct) {
        ExamType[] exams = ExamType.values();
        for (int s = 0; s < subjects.size(); s++) {
            Subject subject = subjects.get(s);
            for (int e = 0; e < exams.length; e++) {
                double score = Math.min(100, Math.max(0, examScores[e] - (s % 3) * 2));
                markRepository.save(new Mark(student, subject, exams[e], score, 100.0));
            }
            attendanceRepository.save(new Attendance(student, subject, Math.min(100, attendancePct - s)));
        }
    }

    /**
     * Helper to seed a student needing attention (weak subjects below 40%).
     */
    private void seedMarksWithWeakSubjects(Student student, List<Subject> subjects) {
        ExamType[] exams = ExamType.values();
        for (int s = 0; s < subjects.size(); s++) {
            Subject subject = subjects.get(s);
            boolean isWeak = (s == 2 || s == 3);
            double base = isWeak ? 33.0 : 58.0;
            for (int e = 0; e < exams.length; e++) {
                double score = Math.min(100, Math.max(0, base + (e % 3) * 2));
                markRepository.save(new Mark(student, subject, exams[e], score, 100.0));
            }
            attendanceRepository.save(new Attendance(student, subject, isWeak ? 66.0 : 78.0));
        }
    }

    /**
     * Helper to seed Semesters 1 through 4 subject grades for SGPA/CGPA demonstrations.
     */
    private void seedSemestersForStudent(Student student, double baseMarks) {
        Object[][] samples = {
            {1, "MAT101", "Engineering Mathematics I", 4.0, Math.min(98.0, baseMarks + 2)},
            {1, "PHY102", "Engineering Physics", 4.0, Math.min(95.0, baseMarks - 3)},
            {1, "CS103", "C Programming & Logic", 3.0, Math.min(99.0, baseMarks + 4)},
            {2, "MAT201", "Engineering Mathematics II", 4.0, Math.min(97.0, baseMarks + 1)},
            {2, "EC202", "Digital Electronics", 3.0, Math.min(94.0, baseMarks - 4)},
            {2, "CS203", "Discrete Mathematics", 4.0, Math.min(96.0, baseMarks + 3)},
            {3, "CS301", "Data Structures", 4.0, Math.min(98.0, baseMarks + 5)},
            {3, "CS302", "Computer Organization", 3.0, Math.min(95.0, baseMarks - 2)},
            {3, "CS303", "Object-Oriented Java", 4.0, Math.min(99.0, baseMarks + 4)},
            {4, "CS401", "Database Management Systems", 4.0, Math.min(97.0, baseMarks + 3)},
            {4, "CS402", "Operating Systems", 4.0, Math.max(32.0, baseMarks - 6)},
            {4, "CS403", "Computer Networks", 3.0, Math.max(34.0, baseMarks - 4)}
        };
        for (Object[] row : samples) {
            semesterRecordRepository.save(new SemesterRecord(
                student,
                (Integer) row[0],
                (String) row[1],
                (String) row[2],
                (Double) row[3],
                (Double) row[4]
            ));
        }
    }
}
