package com.college.tracker.model;

/**
 * Represents the five standard assessment types tracked per subject.
 */
public enum ExamType {
    UNIT_TEST_1("Unit Test 1"),
    UNIT_TEST_2("Unit Test 2"),
    MIDTERM("Midterm"),
    FINAL("Final"),
    ASSIGNMENT("Assignment");

    private final String label;

    /**
     * Constructs an ExamType with a human-readable display label.
     *
     * @param label display name shown in tables and charts
     */
    ExamType(String label) {
        this.label = label;
    }

    /**
     * Returns the display label of the exam type.
     *
     * @return formatted exam name
     */
    public String getLabel() {
        return label;
    }
}
