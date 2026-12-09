# Flashcards

App de flashcards com **repetição espaçada**, no estilo dos apps do Android. Instala na tela inicial do celular, abre em tela cheia e funciona **offline**. Seus baralhos ficam só no seu aparelho: não há conta, servidor nem rastreamento.

**Abrir o app:** https://henriquecorrearaujo-svg.github.io/flashcards/

## O que ele faz

- Baralhos e cartões de pergunta e resposta, com busca e edição.
- Repetição espaçada (variação do SM-2): o app decide quando cada cartão volta. Os botões mostram quando o cartão voltará (por exemplo, "10 min" ou "4 dias").
- Cartão que vira em 3D, com gestos: arraste para a direita (Bom), para a esquerda (Errei) ou para cima (Fácil).
- Desfazer a última resposta, vibração leve e comemoração ao terminar a sessão.
- Voz para estudar idiomas (usa a voz do próprio aparelho).
- Progresso: sequência de dias, taxa de acertos, gráfico dos últimos 7 dias e mapa de 3 meses.
- Tema claro, escuro ou automático.
- Importar e exportar baralhos, para compartilhar com outras pessoas, e backup completo.

## Instalar no celular

- **Android (Chrome):** abra o link, toque em **Instalar** (ou menu ⋮ → *Instalar app*).
- **iPhone (Safari):** toque em Compartilhar → *Adicionar à Tela de Início*.

## Importar cartões

Dentro de um baralho, use o menu ⋮ → *Adicionar vários cartões* ou *Importar cartões de arquivo*. Uma linha por cartão, com a frente e o verso separados por `;`, `|` ou tab:

```
although;embora
whereas;enquanto que
```

Também aceita o arquivo `.json` gerado por *Exportar baralho*, então você pode compartilhar baralhos por mensagem ou pelo próprio GitHub.

## Rodar no computador

Não precisa instalar nada além de um servidor de arquivos simples:

```bash
git clone https://github.com/henriquecorrearaujo-svg/flashcards.git
cd flashcards
python3 -m http.server 8000
# abra http://localhost:8000
```

Testes da lógica (Node 20 ou mais novo):

```bash
npm test
```

## Como o projeto é organizado

```
index.html              página única
css/app.css             visual (Material Design 3, claro e escuro)
js/scheduler.js         algoritmo de repetição espaçada (funções puras, testadas)
js/store.js             dados, importação, exportação e backup
js/app.js               telas, gestos e animações
sw.js                   deixa o app abrir offline
manifest.webmanifest    dados para instalar como app
tests/                  testes automáticos
```

Não há dependências nem etapa de build: o que está no repositório é o que roda.

## Como o agendamento funciona

Cartões novos passam por passos curtos (1 min e 10 min). Ao serem formados, voltam em 1 dia. Depois disso, cada resposta muda o intervalo:

| Resposta | Efeito |
| --- | --- |
| Errei | Volta em 10 min, reduz a facilidade e corta o intervalo pela metade |
| Difícil | Intervalo × 1,2 e facilidade menor |
| Bom | Intervalo × facilidade (começa em 2,5) |
| Fácil | Intervalo × facilidade × 1,3 e facilidade maior |

As revisões vencem **no dia**, não na hora: um cartão marcado para amanhã aparece amanhã de manhã.

## Publicar uma nova versão

1. Altere os arquivos e rode `npm test`.
2. Aumente `VERSION` em `sw.js`, para o celular baixar a versão nova.
3. Faça o commit e envie para a branch `main`. O GitHub Pages publica sozinho.

## Licença

MIT. Veja o arquivo `LICENSE`.
