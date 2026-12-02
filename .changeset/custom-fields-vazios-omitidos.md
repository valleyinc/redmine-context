---
'redmine-context': patch
---

Bundle Markdown sem custom fields vazios (#275): o campo sem valor visível (nulo, texto vazio, só espaços, quebras ou `&nbsp;`, lista sem item visível) sai do bloco, e a seção ganha a linha "1 campo vazio omitido" ou "N campos vazios omitidos", fora do bloco. Se todos forem vazios, a seção fica só com essa linha. O bundle JSON continua com todos os campos. O tamanho do anexo, o atraso das relações, o rodapé e as referências do histórico (`issue #42`, `campo #19`, `Anexo #12`, `Relação (blocks)`) passam a vir inteiros do catálogo de rótulos, com o mesmo texto de antes.
