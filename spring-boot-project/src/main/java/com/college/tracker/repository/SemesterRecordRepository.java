package com.college.tracker.repository;

import com.college.tracker.model.SemesterRecord;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

/**
 * Spring Data JPA repository for managing semester-wise subject marks and credits.
 */
public interface SemesterRecordRepository extends JpaRepository<SemesterRecord, Long> {

    /**
     * Retrieves all semester records for a student sorted by semester and subject code.
     *
     * @param studentId student ID
     * @return ordered list of SemesterRecord entities
     */
    List<SemesterRecord> findByStudentIdOrderBySemesterAscSubjectCodeAsc(Long studentId);

    /**
     * Finds a specific semester subject record for upsert behavior.
     *
     * @param studentId student ID
     * @param semester semester number
     * @param subjectCode course code
     * @return Optional containing matching SemesterRecord
     */
    Optional<SemesterRecord> findByStudentIdAndSemesterAndSubjectCode(Long studentId, Integer semester, String subjectCode);

    /**
     * Deletes all semester records belonging to a student.
     *
     * @param studentId student ID
     */
    void deleteByStudentId(Long studentId);
}
