package com.college.tracker.service;

import com.college.tracker.model.Remark;
import com.college.tracker.model.Student;
import com.college.tracker.model.User;
import com.college.tracker.repository.RemarkRepository;
import com.college.tracker.repository.StudentRepository;
import com.college.tracker.repository.UserRepository;
import jakarta.transaction.Transactional;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.regex.Pattern;

/**
 * Business logic for Student read-only academic queries and self-service profile updates
 * (profile photo upload and password change).
 */
@Service
public class StudentService {

    private static final Pattern VALID_IMAGE_DATA_URL =
        Pattern.compile("^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$");

    private final StudentRepository studentRepository;
    private final UserRepository userRepository;
    private final RemarkRepository remarkRepository;
    private final AcademicCalculationService calcService;
    private final PasswordEncoder passwordEncoder;
    private final PasswordVaultService passwordVaultService;

    /**
     * Injects repositories, calculation service, BCrypt encoder, and password vault.
     */
    public StudentService(
            StudentRepository studentRepository,
            UserRepository userRepository,
            RemarkRepository remarkRepository,
            AcademicCalculationService calcService,
            PasswordEncoder passwordEncoder,
            PasswordVaultService passwordVaultService) {
        this.studentRepository = studentRepository;
        this.userRepository = userRepository;
        this.remarkRepository = remarkRepository;
        this.calcService = calcService;
        this.passwordEncoder = passwordEncoder;
        this.passwordVaultService = passwordVaultService;
    }

    /**
     * Builds the personal academic dashboard data for the currently logged-in student.
     */
    public Map<String, Object> getMyAcademicProfile(String username) {
        Student student = studentRepository.findByUserUsername(username)
            .orElseThrow(() -> new IllegalArgumentException("Student profile not found."));

        Map<String, Object> summary = calcService.buildStudentSummary(student);
        int rank = calcService.computeClassRank(student);
        int totalStudents = studentRepository.findByTeacherUserIdOrderByRollNumberAsc(student.getTeacherUser().getId()).size();

        List<Remark> remarks = remarkRepository.findByStudentIdOrderByCreatedAtDesc(student.getId());
        List<Map<String, Object>> remarkList = new ArrayList<>();
        for (Remark r : remarks) {
            Map<String, Object> rm = new LinkedHashMap<>();
            rm.put("id", r.getId());
            rm.put("message", r.getMessage());
            rm.put("authorName", r.getAuthorName());
            rm.put("createdAt", r.getCreatedAt().toString());
            remarkList.add(rm);
        }

        summary.put("classRank", rank);
        summary.put("totalStudents", totalStudents);
        summary.put("remarks", remarkList);
        return summary;
    }

    /**
     * Returns all semester details, SGPA per semester, and CGPA for the logged-in student.
     */
    public Map<String, Object> getMySemesters(String username) {
        Student student = studentRepository.findByUserUsername(username)
            .orElseThrow(() -> new IllegalArgumentException("Student profile not found."));
        return calcService.buildSemesterTranscript(student);
    }

    /**
     * Updates or removes the logged-in student's profile photo after validating format and size.
     */
    @Transactional
    public Map<String, Object> updateMyPhoto(String username, String photoUrl) {
        Student student = studentRepository.findByUserUsername(username)
            .orElseThrow(() -> new IllegalArgumentException("Student profile not found."));
        String clean = photoUrl == null ? "" : photoUrl.trim();
        if (!clean.isEmpty()) {
            if (clean.length() > 2_200_000 || !VALID_IMAGE_DATA_URL.matcher(clean).matches()) {
                throw new IllegalArgumentException("Please upload a valid PNG, JPG, or WEBP image under 1.5 MB.");
            }
        }
        student.setPhotoUrl(clean.isEmpty() ? null : clean);
        studentRepository.save(student);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("photoUrl", student.getPhotoUrl());
        res.put("message", clean.isEmpty() ? "Profile photo removed." : "Profile photo updated.");
        return res;
    }

    /**
     * Verifies the student's current password, updates BCrypt hash, and syncs the teacher-viewable vault.
     */
    @Transactional
    public void changeMyPassword(String username, String currentPassword, String newPassword) {
        if (currentPassword == null || currentPassword.isEmpty()) {
            throw new IllegalArgumentException("Current password is required.");
        }
        if (newPassword == null || newPassword.length() < 6) {
            throw new IllegalArgumentException("New password must be at least 6 characters.");
        }

        Student student = studentRepository.findByUserUsername(username)
            .orElseThrow(() -> new IllegalArgumentException("Student profile not found."));
        User user = student.getUser();

        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new IllegalArgumentException("Current password is incorrect.");
        }

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);
        student.setPasswordEnc(passwordVaultService.encrypt(newPassword));
        studentRepository.save(student);
    }
}
