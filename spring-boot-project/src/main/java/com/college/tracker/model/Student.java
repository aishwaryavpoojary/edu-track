package com.college.tracker.model;

import jakarta.persistence.*;

/**
 * Represents a student profile in the Students table.
 * Linked one-to-one with a student User login account and many-to-one with their owning Teacher.
 */
@Entity
@Table(
    name = "students",
    uniqueConstraints = @UniqueConstraint(columnNames = {"teacher_user_id", "roll_number"})
)
public class Student {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(name = "roll_number", nullable = false, length = 30)
    private String rollNumber;

    @Column(name = "class_name", nullable = false, length = 80)
    private String className;

    @OneToOne(cascade = CascadeType.ALL, orphanRemoval = true)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "teacher_user_id", nullable = false)
    private User teacherUser;

    @Lob
    @Column(name = "photo_url")
    private String photoUrl;

    @Column(name = "password_enc", length = 512)
    private String passwordEnc;

    /** Default constructor required by JPA. */
    public Student() {}

    /**
     * Constructs a Student linked to their login User account and owning Teacher.
     *
     * @param name full name of the student
     * @param rollNumber student USN / roll number unique within the teacher's class
     * @param className branch or class name
     * @param user associated student User login entity
     * @param teacherUser teacher User who created and manages this student
     */
    public Student(String name, String rollNumber, String className, User user, User teacherUser) {
        this.name = name;
        this.rollNumber = rollNumber;
        this.className = className;
        this.user = user;
        this.teacherUser = teacherUser;
    }

    /** Returns the student's ID. */
    public Long getId() { return id; }

    /** Sets the student's ID. */
    public void setId(Long id) { this.id = id; }

    /** Returns the student's full name. */
    public String getName() { return name; }

    /** Sets the student's full name. */
    public void setName(String name) { this.name = name; }

    /** Returns the USN / roll number. */
    public String getRollNumber() { return rollNumber; }

    /** Sets the USN / roll number. */
    public void setRollNumber(String rollNumber) { this.rollNumber = rollNumber; }

    /** Returns the branch or class name. */
    public String getClassName() { return className; }

    /** Sets the branch or class name. */
    public void setClassName(String className) { this.className = className; }

    /** Returns the associated student User login account. */
    public User getUser() { return user; }

    /** Sets the associated student User login account. */
    public void setUser(User user) { this.user = user; }

    /** Returns the teacher User who owns this student record. */
    public User getTeacherUser() { return teacherUser; }

    /** Sets the teacher User who owns this student record. */
    public void setTeacherUser(User teacherUser) { this.teacherUser = teacherUser; }

    /** Returns the base64 data URL of the student's profile photo, or null. */
    public String getPhotoUrl() { return photoUrl; }

    /** Sets the base64 data URL of the student's profile photo. */
    public void setPhotoUrl(String photoUrl) { this.photoUrl = photoUrl; }

    /** Returns the AES-encrypted password payload for teacher viewing. */
    public String getPasswordEnc() { return passwordEnc; }

    /** Sets the AES-encrypted password payload for teacher viewing. */
    public void setPasswordEnc(String passwordEnc) { this.passwordEnc = passwordEnc; }
}
