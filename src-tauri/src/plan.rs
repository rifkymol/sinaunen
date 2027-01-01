//! Which chapter belongs to which day.

use chrono::{Datelike, Days, NaiveDate};

/// The first study day on or after `from`. Weekdays are 1 (Monday) to 7 (Sunday).
pub fn study_day(from: NaiveDate, weekdays: &[u8]) -> NaiveDate {
    (0..7)
        .map(|n| from + Days::new(n))
        .find(|d| weekdays.contains(&(d.weekday().number_from_monday() as u8)))
        .unwrap_or(from)
}

/// One study day per chapter, starting on or after `from`.
pub fn schedule(from: NaiveDate, count: usize, weekdays: &[u8]) -> Vec<NaiveDate> {
    let mut days = Vec::with_capacity(count);
    let mut next = from;
    for _ in 0..count {
        let day = study_day(next, weekdays);
        days.push(day);
        next = day + Days::new(1);
    }
    days
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2027, 1, d).unwrap()
    }

    #[test]
    fn skips_days_off() {
        // January 1, 2027 is a Friday.
        assert_eq!(schedule(day(1), 4, &[1, 2, 3, 4, 5]), [day(1), day(4), day(5), day(6)]);
        assert_eq!(schedule(day(1), 2, &[7]), [day(3), day(10)]);
    }

    #[test]
    fn every_day_means_no_gaps() {
        assert_eq!(schedule(day(30), 2, &[1, 2, 3, 4, 5, 6, 7]), [day(30), day(31)]);
    }
}
