# Simulador del Cicle de l'Aigua

Un simulador interactiu i pedagògic del cicle hidrològic, amb explicacions
detallades dels fonaments **físics i fisicoquímics** de cadascun dels
processos: evaporació, condensació, precipitació, infiltració, escorrentia
i transpiració.

## ✨ Característiques

- **Simulació visual** amb HTML5 Canvas: partícules d'aigua que segueixen
  trajectòries realistes a través de totes les fases del cicle.
- **Controls interactius**: temperatura, humitat relativa, vent, radiació
  solar i velocitat de simulació.
- **Mesures en temps real** calculades amb fórmules estàndard:
  - Pressió de vapor de saturació — **Magnus-Tetens**
  - Punt de rosada
  - Calor latent de vaporització L<sub>v</sub>(T)
  - Evapotranspiració — **fórmula de Penman**
- **8 pestanyes pedagògiques** que expliquen la física de cada procés:
  - ☀️ Evaporació — energia cinètica molecular, Clausius-Clapeyron, Penman
  - ☁️ Condensació — refredament adiabàtic, nucleació, teoria de Köhler
  - 🌧️ Precipitació — Stokes, Bergeron-Findeisen, Marshall-Palmer
  - 🌱 Infiltració — porositat, llei de Darcy, equació de Richards
  - 🏞️ Escorrentia — Hortonià vs Dunne, equació de Manning
  - 🌳 Transpiració — teoria tensió-cohesió, estomes, eficiència WUE
  - ⚡ Balanç energètic — radiació neta, raó de Bowen, transport meridional
  - 📚 Glossari fisicoquímic

## 🚀 Com executar-lo

No requereix cap dependència. Només cal obrir `index.html` al navegador:

```bash
git clone https://github.com/NilEduAI/simulador_cicle_aigua.git
cd simulador_cicle_aigua
# Obre index.html amb el navegador, o serveix amb un servidor estàtic:
python3 -m http.server 8000
# i visita http://localhost:8000
```

També pot publicar-se directament a **GitHub Pages** activant Pages a la
branca corresponent.

## 📐 Fórmules implementades

| Procés | Fórmula | Ús |
|--------|---------|----|
| Pressió de vapor de saturació | `eₛ(T) = 0.6108 · exp(17.27·T / (T+237.3))` | kPa |
| Pendent eₛ(T) | `Δ = 4098·eₛ / (T+237.3)²` | kPa/°C |
| Punt de rosada | Inversa de Magnus | °C |
| Calor latent | `Lᵥ(T) = 2500.8 − 2.36T + 0.0016T² − 6·10⁻⁵T³` | kJ/kg |
| Evapotranspiració | Penman: `(Δ·Rₙ + γ·f(u)·(eₛ−eₐ)) / (Δ+γ)` | mm/dia |

## 🎯 Per a qui és?

- **Estudiants** de batxillerat o universitat (Ciències Ambientals,
  Geografia, Física, Enginyeria, Química).
- **Docents** que vulguin un recurs visual interactiu per explicar el
  cicle de l'aigua amb rigor científic.
- **Curiosos** interessats en el funcionament físic del clima.

## 📄 Llicència

MIT — Lliure ús, modificació i distribució.

## 🛠️ Estructura

```
.
├── index.html      # Estructura i contingut pedagògic
├── style.css       # Estils
├── script.js       # Simulació i física
└── README.md
```
