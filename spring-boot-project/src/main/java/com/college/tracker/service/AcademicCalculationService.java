package com.college.tracker.service;

import com.college.tracker.model.*;
import com.college.tracker.repository.*;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * Shared calculation service that auto-computes totals, percentages, grades,
 * pass/fail status, weak subjects (<40%), teacher-scoped class ranks,
 * and semester SGPA / cumulative CGPA transcripts.
 */
@Service
public class AcademicCalculationService {

    private final StudentRepository studentRepository;
    private final SubjectRepository subjectRepository;
    private final MarkRepository markRepository;
    private final AttendanceRepository attendanceRepository;
    private final SemesterRecordRepository semesterRecordRepository;

    /**
     * Injects repositories needed to compute student summaries, rankings, and GPA transcripts.
     */
    public AcademicCalculationService(
            StudentRepository studentRepository,
            SubjectRepository subjectRepository,
            MarkRepository markRepository,
            AttendanceRepository attendanceRepository,
            SemesterRecordRepository semesterRecordRepository) {
        this.studentRepository = studentRepository;
        this.subjectRepository = subjectRepository;
        this.markRepository = markRepository;
        this.attendanceRepository = attendanceRepository;
        this.semesterRecordRepository = semesterRecordRepository;
    }

    /**
     * Converts a percentage score into a letter grade.
     *
     * @param percentage overall or subject percentage (0-100)
     * @return grade string (A+, A, B, C, D, or F)
     */
    public String computeGrade(double percentage) {
        if (percentage >= 90) return "A+";
        if (percentage >= 80) return "A";
        if (percentage >= 70) return "B";
        if (percentage >= 60) return "C";
        if (percentage >= 40) return "D";
        return "F";
    }

    /**
     * Converts marks (0-100) to the 10-point SGPA/CGPA letter grade and grade point.
     *
     * @param marks score out of 100
     * @return map containing "grade" and "gradePoint"
     */
    public Map<String, Object> marksToGpaScale(double marks) {
        if (marks >= 90) return Map.of("grade", "O", "gradePoint", 10);
        if (marks >= 80) return Map.of("grade", "A+", "gradePoint", 9);
        if (marks >= 70) return Map.of("grade", "A", "gradePoint", 8);
        if (marks >= 60) return Map.of("grade", "B+", "gradePoint", 7);
        if (marks >= 55) return Map.of("grade", "B", "gradePoint", 6);
        if (marks >= 50) return Map.of("grade", "C", "gradePoint", 5);
        if (marks >= 40) return Map.of("grade", "P", "gradePoint", 4);
        return Map.of("grade", "F", "gradePoint", 0);
    }

    /**
     * Rounds a double value to two decimal places.
     *
     * @param value input number
     * @return rounded value
     */
    public double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    /**
     * Computes a complete academic summary map for a single student using their owning teacher's curriculum.
     *
     * @param student target Student entity
     * @return structured map ready to return as JSON
     */
    public Map<String, Object> buildStudentSummary(Student student) {
        Long teacherId = student.getTeacherUser().getId();
        List<Subject> subjects = subjectRepository.findByTeacherUserIdOrderByIdAsc(teacherId);
        List<Mark> marks = markRepository.findByStudentId(student.getId());
        List<Attendance> attendances = attendanceRepository.findByStudentId(student.getId());

        Map<Long, Map<String, Double>> marksBySubject = new HashMap<>();
        double totalObtained = 0;
        double totalMax = 0;

        for (Mark m : marks) {
            marksBySubject
                .computeIfAbsent(m.getSubject().getId(), k -> new HashMap<>())
                .put(m.getExamType().name(), m.getMarksObtained());
            totalObtained += m.getMarksObtained();
            totalMax += m.getMaxMarks();
        }

        Map<Long, Double> attendanceMap = new HashMap<>();
        for (Attendance a : attendances) {
            attendanceMap.put(a.getSubject().getId(), a.getPercentage());
        }

        List<Map<String, Object>> subjectRows = new ArrayList<>();
        List<String> weakSubjects = new ArrayList<>();
        double attendanceSum = 0;
        int attendanceCount = 0;

        for (Subject subject : subjects) {
            Map<String, Double> examMap = marksBySubject.getOrDefault(subject.getId(), Map.of());
            double subjSum = 0;
            int subjExamCount = 0;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("subjectId", subject.getId());
            row.put("subjectCode", subject.getCode());
            row.put("subjectName", subject.getName());

            for (ExamType exam : ExamType.values()) {
                Double score = examMap.get(exam.name());
                row.put(exam.name(), score);
                if (score != null) {
                    subjSum += score;
                    subjExamCount++;
                }
            }

            Double subjPct = subjExamCount > 0 ? round2(subjSum / subjExamCount) : null;
            boolean isWeak = subjPct != null && subjPct < 40.0;
            if (isWeak) {
                weakSubjects.add(subject.getName());
            }

            Double att = attendanceMap.get(subject.getId());
            if (att != null) {
                attendanceSum += att;
                attendanceCount++;
            }

            row.put("averagePercentage", subjPct);
            row.put("grade", subjPct != null ? computeGrade(subjPct) : "-");
            row.put("weak", isWeak);
            row.put("attendancePercentage", att);
            subjectRows.add(row);
        }

        double overallPct = totalMax > 0 ? round2((totalObtained / totalMax) * 100.0) : 0.0;
        double overallAttendance = attendanceCount > 0 ? round2(attendanceSum / attendanceCount) : 0.0;
        boolean hasMarks = totalMax > 0;
        String status = !hasMarks ? "Pending" : (overallPct >= 40.0 && weakSubjects.isEmpty() ? "Pass" : "Fail");

        Map<String, Double> examTrend = new LinkedHashMap<>();
        for (ExamType exam : ExamType.values()) {
            double sum = 0;
            int count = 0;
            for (Mark m : marks) {
                if (m.getExamType() == exam) {
                    sum += (m.getMarksObtained() / m.getMaxMarks()) * 100.0;
                    count++;
                }
            }
            examTrend.put(exam.getLabel(), count > 0 ? round2(sum / count) : 0.0);
        }

        String passwordHash = student.getUser().getPasswordHash();
        boolean hasPassword = passwordHash != null && !passwordHash.isBlank();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", student.getId());
        result.put("name", student.getName());
        result.put("rollNumber", student.getRollNumber());
        result.put("className", student.getClassName());
        result.put("username", student.getUser().getUsername());
        result.put("hasPassword", hasPassword);
        result.put("photoUrl", student.getPhotoUrl());
        result.put("totalObtained", round2(totalObtained));
        result.put("totalMax", round2(totalMax));
        result.put("overallPercentage", overallPct);
        result.put("grade", hasMarks ? computeGrade(overallPct) : "-");
        result.put("status", status);
        result.put("overallAttendance", overallAttendance);
        result.put("weakSubjects", weakSubjects);
        result.put("needsAttention", (hasMarks && (overallPct < 40.0 || !weakSubjects.isEmpty())) || (attendanceCount > 0 && overallAttendance < 75.0));
        result.put("subjectRows", subjectRows);
        result.put("examTrend", examTrend);
        return result;
    }

    /**
     * Computes the class rank of a student within their owning teacher's class.
     *
     * @param student target Student entity
     * @return 1-based class rank (1 = highest overall percentage)
     */
    public int computeClassRank(Student student) {
        List<Student> classPeers = studentRepository.findByTeacherUserIdOrderByRollNumberAsc(student.getTeacherUser().getId());
        List<Map.Entry<Long, Double>> scores = new ArrayList<>();
        for (Student s : classPeers) {
            Map<String, Object> summary = buildStudentSummary(s);
            scores.add(Map.entry(s.getId(), (Double) summary.get("overallPercentage")));
        }
        scores.sort((a, b) -> Double.compare(b.getValue(), a.getValue()));
        for (int i = 0; i < scores.size(); i++) {
            if (scores.get(i).getKey().equals(student.getId())) {
                return i + 1;
            }
        }
        return classPeers.size();
    }

    /**
     * Builds the full semester-wise academic transcript with SGPA per semester and cumulative CGPA.
     *
     * @param student target Student entity
     * @return structured transcript JSON map
     */
    public Map<String, Object> buildSemesterTranscript(Student student) {
        List<SemesterRecord> records = semesterRecordRepository.findByStudentIdOrderBySemesterAscSubjectCodeAsc(student.getId());
        Map<Integer, List<SemesterRecord>> grouped = new TreeMap<>();
        for (SemesterRecord rec : records) {
            grouped.computeIfAbsent(rec.getSemester(), k -> new ArrayList<>()).add(rec);
        }

        double overallCredits = 0;
        double overallCreditPoints = 0;
        List<Map<String, Object>> semesters = new ArrayList<>();

        for (Map.Entry<Integer, List<SemesterRecord>> entry : grouped.entrySet()) {
            int semNumber = entry.getKey();
            List<SemesterRecord> list = entry.getValue();
            double semCredits = 0;
            double semCreditPoints = 0;
            double marksSum = 0;
            int passedCount = 0;
            List<Map<String, Object>> subjects = new ArrayList<>();

            for (SemesterRecord item : list) {
                Map<String, Object> scale = marksToGpaScale(item.getMarks());
                String grade = (String) scale.get("grade");
                int gp = (Integer) scale.get("gradePoint");
                double cp = round2(item.getCredits() * gp);

                semCredits += item.getCredits();
                semCreditPoints += cp;
                marksSum += item.getMarks();
                if (gp > 0) passedCount++;

                Map<String, Object> subMap = new LinkedHashMap<>();
                subMap.put("id", item.getId());
                subMap.put("semester", item.getSemester());
                subMap.put("subjectCode", item.getSubjectCode());
                subMap.put("subjectName", item.getSubjectName());
                subMap.put("credits", item.getCredits());
                subMap.put("marks", item.getMarks());
                subMap.put("grade", grade);
                subMap.put("gradePoint", gp);
                subMap.put("creditPoints", cp);
                subjects.add(subMap);
            }

            overallCredits += semCredits;
            overallCreditPoints += semCreditPoints;

            Map<String, Object> semMap = new LinkedHashMap<>();
            semMap.put("semester", semNumber);
            semMap.put("sgpa", semCredits > 0 ? round2(semCreditPoints / semCredits) : 0.0);
            semMap.put("totalCredits", round2(semCredits));
            semMap.put("totalCreditPoints", round2(semCreditPoints));
            semMap.put("averageMarks", !list.isEmpty() ? round2(marksSum / list.size()) : 0.0);
            semMap.put("passedCount", passedCount);
            semMap.put("totalSubjects", list.size());
            semMap.put("subjects", subjects);
            semesters.add(semMap);
        }

        Map<String, Object> transcript = new LinkedHashMap<>();
        transcript.put("studentId", student.getId());
        transcript.put("studentName", student.getName());
        transcript.put("rollNumber", student.getRollNumber());
        transcript.put("className", student.getClassName());
        transcript.put("cgpa", overallCredits > 0 ? round2(overallCreditPoints / overallCredits) : 0.0);
        transcript.put("totalCredits", round2(overallCredits));
        transcript.put("totalSemesters", semesters.size());
        transcript.put("semesters", semesters);
        return transcript;
    }
}
