package com.college.tracker.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * Represents a teacher's written remark or feedback for a student.
 */
@Entity
@Table(name = "remarks")
public class Remark {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    @JoinColumn(name = "student_id", nullable = false)
    private Student student;

    @Column(nullable = false, length = 500)
    private String message;

    @Column(name = "author_name", nullable = false, length = 80)
    private String authorName;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    /** Default constructor required by JPA. */
    public Remark() {}

    /**
     * Constructs a Remark entry for a student.
     *
     * @param student recipient student
     * @param message feedback text
     * @param authorName teacher username or name
     */
    public Remark(Student student, String message, String authorName) {
        this.student = student;
        this.message = message;
        this.authorName = authorName;
        this.createdAt = LocalDateTime.now();
    }

    /** Returns the remark ID. */
    public Long getId() { return id; }

    /** Sets the remark ID. */
    public void setId(Long id) { this.id = id; }

    /** Returns the student associated with this remark. */
    public Student getStudent() { return student; }

    /** Sets the student associated with this remark. */
    public void setStudent(Student student) { this.student = student; }

    /** Returns the feedback text. */
    public String getMessage() { return message; }

    /** Sets the feedback text. */
    public void setMessage(String message) { this.message = message; }

    /** Returns the author's name. */
    public String getAuthorName() { return authorName; }

    /** Sets the author's name. */
    public void setAuthorName(String authorName) { this.authorName = authorName; }

    /** Returns when the remark was created. */
    public LocalDateTime getCreatedAt() { return createdAt; }

    /** Sets the creation timestamp. */
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
