package com.college.tracker.repository;

import com.college.tracker.model.Subject;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

/**
 * Spring Data JPA repository for managing teacher-scoped Subjects.
 */
public interface SubjectRepository extends JpaRepository<Subject, Long> {

    /**
     * Returns all curriculum subjects owned by a specific teacher.
     *
     * @param teacherUserId teacher's User ID
     * @return ordered list of Subject entities
     */
    List<Subject> findByTeacherUserIdOrderByIdAsc(Long teacherUserId);

    /**
     * Finds a subject by ID only if owned by the specified teacher.
     *
     * @param id subject ID
     * @param teacherUserId teacher's User ID
     * @return Optional containing Subject
     */
    Optional<Subject> findByIdAndTeacherUserId(Long id, Long teacherUserId);

    /**
     * Checks whether a subject code already exists for a teacher.
     *
     * @param teacherUserId teacher's User ID
     * @param code unique course code within teacher's curriculum
     * @return true if code exists
     */
    boolean existsByTeacherUserIdAndCode(Long teacherUserId, String code);
}
