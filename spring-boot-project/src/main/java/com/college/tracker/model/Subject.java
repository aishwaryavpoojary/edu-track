package com.college.tracker.model;

import jakarta.persistence.*;

/**
 * Represents an academic subject in the Subjects table, scoped to an owning Teacher.
 */
@Entity
@Table(
    name = "subjects",
    uniqueConstraints = @UniqueConstraint(columnNames = {"teacher_user_id", "code"})
)
public class Subject {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "teacher_user_id", nullable = false)
    private User teacherUser;

    @Column(nullable = false, length = 20)
    private String code;

    @Column(nullable = false, length = 100)
    private String name;

    /** Default constructor required by JPA. */
    public Subject() {}

    /**
     * Constructs a Subject owned by a specific Teacher.
     *
     * @param teacherUser owning teacher User
     * @param code short subject code (e.g., CS301)
     * @param name full subject name
     */
    public Subject(User teacherUser, String code, String name) {
        this.teacherUser = teacherUser;
        this.code = code;
        this.name = name;
    }

    /** Returns the subject's ID. */
    public Long getId() { return id; }

    /** Sets the subject's ID. */
    public void setId(Long id) { this.id = id; }

    /** Returns the owning teacher User. */
    public User getTeacherUser() { return teacherUser; }

    /** Sets the owning teacher User. */
    public void setTeacherUser(User teacherUser) { this.teacherUser = teacherUser; }

    /** Returns the subject code. */
    public String getCode() { return code; }

    /** Sets the subject code. */
    public void setCode(String code) { this.code = code; }

    /** Returns the subject name. */
    public String getName() { return name; }

    /** Sets the subject name. */
    public void setName(String name) { this.name = name; }
}
