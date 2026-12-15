---
'redmine-context': patch
---

Neutralização da fence `<untrusted-content>` (#406): depois do nome, a tag não atravessa mais fim de linha, então um `>` de outra linha (`x>y.png`) sai como está, em vez de virar `›`. Caracteres que a normalização expande muito sem formar tag (como U+FDFA) não multiplicam mais a memória da detecção: texto hostil de 16 MiB usava 3,3 GB e agora usa 1,4 GB. O texto legítimo e a proteção não mudam.
