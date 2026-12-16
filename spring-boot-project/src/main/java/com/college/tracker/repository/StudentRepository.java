package com.college.tracker.repository;

import com.college.tracker.model.Student;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

/**
 * Spring Data JPA repository for managing Student profile records scoped by Teacher.
 */
public interface StudentRepository extends JpaRepository<Student, Long> {

    /**
     * Finds a student profile using their associated User's username.
     *
     * @param username student's login username
     * @return Optional containing the Student profile
     */
    Optional<Student> findByUserUsername(String username);

    /**
     * Returns all students created and managed by a specific teacher, ordered by USN/roll number.
     *
     * @param teacherUserId teacher's User ID
     * @return ordered list of Student entities
     */
    List<Student> findByTeacherUserIdOrderByRollNumberAsc(Long teacherUserId);

    /**
     * Finds a student by ID only if owned by the specified teacher.
     *
     * @param id student ID
     * @param teacherUserId owning teacher's User ID
     * @return Optional containing the Student if owned by the teacher
     */
    Optional<Student> findByIdAndTeacherUserId(Long id, Long teacherUserId);

    /**
     * Checks whether a USN/roll number is already assigned within a teacher's class.
     *
     * @param teacherUserId teacher's User ID
     * @param rollNumber USN / roll number
     * @return true if already exists in that teacher's class
     */
    boolean existsByTeacherUserIdAndRollNumber(Long teacherUserId, String rollNumber);
}
