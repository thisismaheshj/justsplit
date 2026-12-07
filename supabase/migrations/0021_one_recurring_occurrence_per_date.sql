-- ============================================================================
-- A recurring template can produce at most one expense per date.
--
-- Due occurrences are created by whichever member's app notices them first.
-- Each app used to give the new expense a random id, so two members opening
-- the group around the time a bill fell due could both create it and charge
-- the group twice. The app now derives the id from the template and the date
-- (lib/id.ts recurringOccurrenceId), so the second save finds the first; this
-- index is the backstop, including for apps still running an older build.
-- ============================================================================

create unique index if not exists expenses_one_occurrence_per_date
  on public.expenses (recurring_expense_id, date)
  where recurring_expense_id is not null;
