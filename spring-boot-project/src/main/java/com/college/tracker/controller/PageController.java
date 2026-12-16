package com.college.tracker.controller;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * Maps root URL requests cleanly to the static landing page.
 */
@Controller
public class PageController {

    /**
     * Redirects or forwards "/" to index.html.
     *
     * @return forward directive for index.html
     */
    @GetMapping("/")
    public String home() {
        return "forward:/index.html";
    }
}
