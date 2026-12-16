package com.college.tracker.repository;

import com.college.tracker.model.Attendance;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

/**
 * Spring Data JPA repository for managing student Attendance percentages.
 */
public interface AttendanceRepository extends JpaRepository<Attendance, Long> {

    /**
     * Retrieves all subject attendance records for a student.
     *
     * @param studentId ID of the student
     * @return list of Attendance records
     */
    List<Attendance> findByStudentId(Long studentId);

    /**
     * Finds an attendance record for a specific student and subject.
     *
     * @param studentId student ID
     * @param subjectId subject ID
     * @return Optional containing the Attendance record
     */
    Optional<Attendance> findByStudentIdAndSubjectId(Long studentId, Long subjectId);

    /**
     * Deletes all attendance records belonging to a student.
     *
     * @param studentId student ID
     */
    void deleteByStudentId(Long studentId);

    /**
     * Deletes all attendance records belonging to a subject.
     *
     * @param subjectId subject ID
     */
    void deleteBySubjectId(Long subjectId);
}
