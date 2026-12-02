# Fluxogramas

## 1. Vida de um agente (andares)

```mermaid
flowchart TD
    A[Novato entra no Laboratório<br/>área com menos cobertura] --> B[Consulta o histórico da área no vault]
    B --> C[Registra hipótese<br/>nota no vault + cartão no mural]
    C --> D[Backtest<br/>dados de desenvolvimento x avaliação]
    D --> E{Critérios do Laboratório<br/>cumpridos?}
    E -- não --> C
    E -- sim --> F[Promoção: elevador para a Mesa simulada<br/>abre 1 vaga, entra 1 novato]
    F --> G[Mesa simulada<br/>cotação atual + custos]
    G --> H{Critérios cumpridos?}
    H -- sim --> I[Mesa Exness Demo<br/>conta compartilhada US$ 1.800]
    I --> J{Consistente?}
    J -- sim --> K[Mesa sênior<br/>limites maiores, comenta propostas]
    K --> L{Revisão ou violação de risco?}
    L -- sim --> M[Rebaixado]
    M --> N{Laboratório tem vaga?}
    N -- não --> O[Em revisão: analisa e conversa, sem abrir posição]
    O --> N
    N -- sim --> C
```

## 2. De uma notícia até a ordem

```mermaid
flowchart LR
    N[Manchete chega<br/>fonte, horário, ao vivo/replay] --> TV[TV do lounge]
    TV --> CV[Agentes conversam<br/>mensagem com evidência]
    CV --> H[Hipótese no mural + nota no vault]
    H --> T[Teste]
    T --> P[Ordem proposta]
    P --> R{Risco no backend<br/>estado, teto, margem,<br/>volume mínimo/passo, pausa}
    R -- rejeita --> X[Ordem rejeitada<br/>motivo no PC]
    R -- aprova --> B[Corretora: simulador,<br/>Exness Demo ou Binance Testnet]
    B --> E[Execução / reconciliação]
    E --> PL[P&L, orçamento e estado atualizados]
    PL --> V[Resultado no vault e no histórico]
```

## 3. Orçamento de um agente (exemplo da demo)

```mermaid
flowchart LR
    S1[Limite US$ 50] -->|sessão termina com 35| S2[Teto reduzido a US$ 25<br/>estado: cauteloso]
    S2 -->|sessões aprovadas| S3[US$ 35]
    S3 -->|sessões aprovadas| S4[US$ 50]
```

## 4. Ordem para a corretora (segurança)

```mermaid
flowchart TD
    A[Conectar] --> B{Conta é demo/testnet?}
    B -- não --> Z[Encerra a conexão de execução<br/>recusa ordens]
    B -- sim --> C[Estado da conta conhecido?]
    C -- não --> R[Reconcilia com o terminal<br/>sem ordens novas até terminar]
    R --> C
    C -- sim --> D[Envia ordem com ID persistente]
    D --> F{Falha de rede?}
    F -- sim --> G[Confere se a ordem chegou<br/>antes de qualquer retry]
    G --> C
    F -- não --> H[Atribui a execução ao agente]
```
