package com.college.tracker.model;

import jakarta.persistence.*;

/**
 * Represents a semester-wise subject entry used to compute SGPA and Cumulative CGPA.
 */
@Entity
@Table(
    name = "semester_records",
    uniqueConstraints = @UniqueConstraint(columnNames = {"student_id", "semester", "subject_code"})
)
public class SemesterRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "student_id", nullable = false)
    private Student student;

    @Column(nullable = false)
    private Integer semester;

    @Column(name = "subject_code", nullable = false, length = 20)
    private String subjectCode;

    @Column(name = "subject_name", nullable = false, length = 120)
    private String subjectName;

    @Column(nullable = false)
    private Double credits;

    @Column(nullable = false)
    private Double marks;

    /** Default constructor required by JPA. */
    public SemesterRecord() {}

    /**
     * Constructs a SemesterRecord entry for SGPA/CGPA tracking.
     *
     * @param student student entity
     * @param semester semester number (1..12)
     * @param subjectCode course code
     * @param subjectName course title
     * @param credits subject credit weight
     * @param marks marks scored (0..100)
     */
    public SemesterRecord(Student student, Integer semester, String subjectCode, String subjectName, Double credits, Double marks) {
        this.student = student;
        this.semester = semester;
        this.subjectCode = subjectCode;
        this.subjectName = subjectName;
        this.credits = credits;
        this.marks = marks;
    }

    /** Returns record ID. */
    public Long getId() { return id; }

    /** Sets record ID. */
    public void setId(Long id) { this.id = id; }

    /** Returns owning Student. */
    public Student getStudent() { return student; }

    /** Sets owning Student. */
    public void setStudent(Student student) { this.student = student; }

    /** Returns semester number. */
    public Integer getSemester() { return semester; }

    /** Sets semester number. */
    public void setSemester(Integer semester) { this.semester = semester; }

    /** Returns subject code. */
    public String getSubjectCode() { return subjectCode; }

    /** Sets subject code. */
    public void setSubjectCode(String subjectCode) { this.subjectCode = subjectCode; }

    /** Returns subject name. */
    public String getSubjectName() { return subjectName; }

    /** Sets subject name. */
    public void setSubjectName(String subjectName) { this.subjectName = subjectName; }

    /** Returns credit value. */
    public Double getCredits() { return credits; }

    /** Sets credit value. */
    public void setCredits(Double credits) { this.credits = credits; }

    /** Returns marks scored (0..100). */
    public Double getMarks() { return marks; }

    /** Sets marks scored (0..100). */
    public void setMarks(Double marks) { this.marks = marks; }
}
