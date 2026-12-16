package com.college.tracker.repository;

import com.college.tracker.model.Remark;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

/**
 * Spring Data JPA repository for managing teacher Remarks for students.
 */
public interface RemarkRepository extends JpaRepository<Remark, Long> {

    /**
     * Retrieves all remarks for a student ordered newest first.
     *
     * @param studentId ID of the student
     * @return ordered list of Remark entities
     */
    List<Remark> findByStudentIdOrderByCreatedAtDesc(Long studentId);

    /**
     * Deletes all remarks belonging to a student.
     *
     * @param studentId student ID
     */
    void deleteByStudentId(Long studentId);
}
