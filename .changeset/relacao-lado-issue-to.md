---
'redmine-context': patch
---

Bundle Markdown: a relação vista do lado `issue_to` aponta para a outra issue (o `issue_id`) em vez da própria, e os tipos direcionais saem invertidos desse lado (`blocks` ↔ `blocked`, `precedes` ↔ `follows`, `duplicates` ↔ `duplicated`, `copied_to` ↔ `copied_from`) (#385). `relates` e tipos de plugin saem como vieram. O bundle JSON não muda: continua com `issue_id`, `issue_to_id` e `relation_type` crus do Redmine.
