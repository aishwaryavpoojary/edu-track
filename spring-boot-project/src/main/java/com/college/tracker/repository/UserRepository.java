package com.college.tracker.repository;

import com.college.tracker.model.Role;
import com.college.tracker.model.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

/**
 * Spring Data JPA repository for managing User login records.
 */
public interface UserRepository extends JpaRepository<User, Long> {

    /**
     * Finds a user account by its unique username.
     *
     * @param username login username
     * @return Optional containing the matching User if found
     */
    Optional<User> findByUsername(String username);

    /**
     * Checks whether a username already exists in the database.
     *
     * @param username login username to check
     * @return true if taken, false otherwise
     */
    boolean existsByUsername(String username);

    /**
     * Counts users having a specific role (TEACHER or STUDENT).
     *
     * @param role user role
     * @return number of accounts with that role
     */
    long countByRole(Role role);
}
