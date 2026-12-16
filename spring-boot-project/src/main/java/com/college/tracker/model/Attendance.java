package com.college.tracker.model;

import jakarta.persistence.*;

/**
 * Represents a student's attendance percentage for a specific subject.
 * Unique constraint ensures one attendance record per (student, subject) pair.
 */
@Entity
@Table(
    name = "attendance",
    uniqueConstraints = @UniqueConstraint(columnNames = {"student_id", "subject_id"})
)
public class Attendance {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    @JoinColumn(name = "student_id", nullable = false)
    private Student student;

    @ManyToOne(optional = false)
    @JoinColumn(name = "subject_id", nullable = false)
    private Subject subject;

    @Column(nullable = false)
    private Double percentage;

    /** Default constructor required by JPA. */
    public Attendance() {}

    /**
     * Constructs an Attendance entry for a student and subject.
     *
     * @param student student whose attendance is tracked
     * @param subject subject for the attendance record
     * @param percentage attendance percentage (0 to 100)
     */
    public Attendance(Student student, Subject subject, Double percentage) {
        this.student = student;
        this.subject = subject;
        this.percentage = percentage;
    }

    /** Returns the attendance record ID. */
    public Long getId() { return id; }

    /** Sets the attendance record ID. */
    public void setId(Long id) { this.id = id; }

    /** Returns the student associated with this attendance record. */
    public Student getStudent() { return student; }

    /** Sets the student associated with this attendance record. */
    public void setStudent(Student student) { this.student = student; }

    /** Returns the subject associated with this attendance record. */
    public Subject getSubject() { return subject; }

    /** Sets the subject associated with this attendance record. */
    public void setSubject(Subject subject) { this.subject = subject; }

    /** Returns the attendance percentage. */
    public Double getPercentage() { return percentage; }

    /** Sets the attendance percentage. */
    public void setPercentage(Double percentage) { this.percentage = percentage; }
}
