package com.nutricionalcoach.dto;

import java.util.List;

/**
 * A draft plan written by AI. The nutritionist checks and edits it before a patient sees it.
 *
 * @param summary    one or two sentences on why this plan fits
 * @param diet       diet changes, short enough for the review form
 * @param training   training changes, short enough for the review form
 * @param meals      meal ideas
 * @param checkFirst what the nutritionist should confirm before using the plan
 */
public record SmartPlan(String summary, String diet, String training, List<Meal> meals, List<String> checkFirst) {

    /**
     * @param time when to eat it, for example "Breakfast"
     * @param idea the meal, in one sentence
     */
    public record Meal(String time, String idea) {
    }
}