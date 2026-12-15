---
'redmine-context': patch
---

Neutralização da fence `<untrusted-content>` (#406): um `>` na linha seguinte à tag (`x>y.png`) sai como está, em vez de virar `›`. Texto hostil com caracteres que a normalização Unicode expande muito usa bem menos memória na detecção. O texto legítimo e a proteção não mudam.
