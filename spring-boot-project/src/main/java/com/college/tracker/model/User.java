package com.college.tracker.model;

import jakarta.persistence.*;

/**
 * Represents a login account in the Users table.
 * Stores username, BCrypt-hashed password, and role (TEACHER or STUDENT).
 */
@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 60)
    private String username;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Role role;

    /**
     * Default constructor required by JPA.
     */
    public User() {}

    /**
     * Creates a new User account with hashed password and assigned role.
     *
     * @param username unique login username
     * @param passwordHash BCrypt-hashed password
     * @param role user role (TEACHER or STUDENT)
     */
    public User(String username, String passwordHash, Role role) {
        this.username = username;
        this.passwordHash = passwordHash;
        this.role = role;
    }

    /** Returns the user's database ID. */
    public Long getId() { return id; }

    /** Sets the user's database ID. */
    public void setId(Long id) { this.id = id; }

    /** Returns the unique login username. */
    public String getUsername() { return username; }

    /** Updates the unique login username. */
    public void setUsername(String username) { this.username = username; }

    /** Returns the BCrypt password hash. */
    public String getPasswordHash() { return passwordHash; }

    /** Sets the BCrypt password hash. */
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }

    /** Returns the user's role. */
    public Role getRole() { return role; }

    /** Sets the user's role. */
    public void setRole(Role role) { this.role = role; }
}
