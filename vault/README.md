# Vault do Trading Floors (cérebro dos agentes)

Abra esta pasta no Obsidian com "Open folder as vault". O backend lê e escreve as notas direto no disco, então tudo funciona com o Obsidian fechado.

| Pasta | O que guarda |
|-------|--------------|
| `Agentes/` | Uma nota por agente (ID, personalidade, estado, andar) e o diário dele (`Agentes/<id>/Diario/AAAA-MM-DD.md`) |
| `Pesquisas/` | Pesquisas e hipóteses (o cartão do mural aponta para cá) |
| `Estrategias/` | Estratégias versionadas (`<nome>-v<N>.md`); revisão = versão nova |
| `Resultados/` | Backtests e sessões, com IDs das evidências |
| `Revisoes/` | Revisões, rebaixamentos, mudanças de orçamento |
| `Noticias/` | Manchetes usadas, com fonte, link e horário |
| `Mercados/<área>/` | Índice por mercado (cripto, ouro, prata, forex, ações, índices) para o novato consultar |
| `Equipe/` | Decisões da equipe que constrói o projeto |
| `_templates/` | Modelos de nota |

Todas as notas levam frontmatter com `fonte`, `autor`, `data`, `mercado`, `versao_estrategia`, `evidencias` e `conhecido_em`. O replay só mostra notas com `conhecido_em` até o horário simulado.
