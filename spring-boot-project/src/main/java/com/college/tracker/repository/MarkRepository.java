package com.college.tracker.repository;

import com.college.tracker.model.ExamType;
import com.college.tracker.model.Mark;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

/**
 * Spring Data JPA repository for managing student Marks across subjects and exams.
 */
public interface MarkRepository extends JpaRepository<Mark, Long> {

    /**
     * Retrieves all marks recorded for a given student.
     *
     * @param studentId ID of the student
     * @return list of Mark entities
     */
    List<Mark> findByStudentId(Long studentId);

    /**
     * Finds a specific mark record by student, subject, and exam type.
     *
     * @param studentId student ID
     * @param subjectId subject ID
     * @param examType exam type enum
     * @return Optional containing the matching Mark
     */
    Optional<Mark> findByStudentIdAndSubjectIdAndExamType(Long studentId, Long subjectId, ExamType examType);

    /**
     * Deletes all marks associated with a student (used when deleting a student account).
     *
     * @param studentId ID of the student
     */
    void deleteByStudentId(Long studentId);

    /**
     * Deletes all marks associated with a subject.
     *
     * @param subjectId ID of the subject
     */
    void deleteBySubjectId(Long subjectId);
}
