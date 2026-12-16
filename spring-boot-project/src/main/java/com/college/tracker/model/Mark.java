package com.college.tracker.model;

import jakarta.persistence.*;

/**
 * Represents marks scored by a student in a specific subject and exam type.
 * Unique constraint prevents duplicate marks for the same (student, subject, examType).
 */
@Entity
@Table(
    name = "marks",
    uniqueConstraints = @UniqueConstraint(columnNames = {"student_id", "subject_id", "exam_type"})
)
public class Mark {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    @JoinColumn(name = "student_id", nullable = false)
    private Student student;

    @ManyToOne(optional = false)
    @JoinColumn(name = "subject_id", nullable = false)
    private Subject subject;

    @Enumerated(EnumType.STRING)
    @Column(name = "exam_type", nullable = false, length = 30)
    private ExamType examType;

    @Column(name = "marks_obtained", nullable = false)
    private Double marksObtained;

    @Column(name = "max_marks", nullable = false)
    private Double maxMarks = 100.0;

    /** Default constructor required by JPA. */
    public Mark() {}

    /**
     * Constructs a Mark entry for a student, subject, and exam.
     *
     * @param student student receiving the mark
     * @param subject subject assessed
     * @param examType type of exam
     * @param marksObtained score achieved
     * @param maxMarks maximum possible score (default 100)
     */
    public Mark(Student student, Subject subject, ExamType examType, Double marksObtained, Double maxMarks) {
        this.student = student;
        this.subject = subject;
        this.examType = examType;
        this.marksObtained = marksObtained;
        this.maxMarks = maxMarks;
    }

    /** Returns the mark ID. */
    public Long getId() { return id; }

    /** Sets the mark ID. */
    public void setId(Long id) { this.id = id; }

    /** Returns the student associated with this mark. */
    public Student getStudent() { return student; }

    /** Sets the student associated with this mark. */
    public void setStudent(Student student) { this.student = student; }

    /** Returns the subject associated with this mark. */
    public Subject getSubject() { return subject; }

    /** Sets the subject associated with this mark. */
    public void setSubject(Subject subject) { this.subject = subject; }

    /** Returns the exam type. */
    public ExamType getExamType() { return examType; }

    /** Sets the exam type. */
    public void setExamType(ExamType examType) { this.examType = examType; }

    /** Returns marks obtained. */
    public Double getMarksObtained() { return marksObtained; }

    /** Sets marks obtained. */
    public void setMarksObtained(Double marksObtained) { this.marksObtained = marksObtained; }

    /** Returns maximum possible marks. */
    public Double getMaxMarks() { return maxMarks; }

    /** Sets maximum possible marks. */
    public void setMaxMarks(Double maxMarks) { this.maxMarks = maxMarks; }
}
