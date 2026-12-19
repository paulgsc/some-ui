# Pull Request Template

## Description

Please include a summary of the changes and the related issue. Please also include relevant motivation and context.

## Superseded

What this change made obsolete (code, tests, docs) and removed, or "None" and why. If it adds
something existing code already does, name that code and say why both must exist.

## Calls I made

<!--
Each gray-area call this change made: a choice between options that no check, convention or
earlier owner decision settles, that the owner would notice on the screen or in how they work.
Record each one as docs/calls/<ID>.json (who made it, why it was gray, the options, how to
undo it), put `Call: <ID>` in the commit that makes it, and list the IDs here with a line each.
"None" if there were none. The weekly call reads docs/calls/, not this section
(CLAUDE.md, "Two kinds of pull request").
-->

## Change kind

`story` (the user story moved: behaviour added or retired) or `defect` (code failed in a state
its story already covered), as in every commit's `Change-Kind:` trailer. See `CLAUDE.md`,
"Two kinds of pull request".

For a defect, give:

- the promise it declares or amends: its ID and where it lives;
- its **Claim**;
- its **Family**, and the dimensions that generate it;
- its **Proof**, and how it reaches each dimension;
- any **Tolerance**;
- its relation to each earlier promise it touches (Breaks, Widens or Shares, with that
  promise's ID), or New;
- the family it checked: every other place that shares the failing mechanism, fixed here or
  linked to its issue (the commit's `Siblings:` trailer);
- which check could have caught the failure, and why none did.

## Type of Change

Please delete options that are not relevant.

- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update

## Checklist

- [ ] My code follows the style guidelines of this project
- [ ] I have performed a self-review of my own code
- [ ] I have commented my code, particularly in hard-to-understand areas
- [ ] I have made corresponding changes to the documentation
- [ ] My changes generate no new warnings
- [ ] I have added tests that prove my fix is effective or that my feature works
- [ ] New and existing unit tests pass locally with my changes
- [ ] Any dependent changes have been merged and published in downstream modules

## Screenshots

Please add any relevant screenshots for changes that affect the UI.
