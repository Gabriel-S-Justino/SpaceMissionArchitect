# Validação científica

Execute o cenário reproduzível com npm test -- scientific-reference. Cada vetor imprime a referência, o valor obtido, os erros absoluto e relativo e a tolerância absoluta. São 11 comparações analíticas em SI, com os parâmetros gravitacionais do catálogo, sem forças perturbadoras. Os casos usam um referencial inercial centrado no corpo pertinente e condições geométricas sem dependência de época.

| Caso | Referência e resultado arredondados | Maior erro absoluto |
|---|---|---:|
| LEO circular 400 km | 7668,558175 m/s; 5553,624271 s | 0 |
| Hohmann 300 km → GEO de raio 42164 km | 2425,729909 e 1466,824478 m/s; 18990,131738 s | 4,55 × 10⁻¹³ m/s |
| Terra–Lua coplanar, estacionamento de 200 km, apogeu a 384400 km e captura circular a 50 km | 3131,345014 m/s; 430095,303924 s; LOI 829,235912 m/s | 4,55 × 10⁻¹³ m/s |
| Hohmann heliocêntrica Terra–Júpiter | excesso na chegada 5643,287290 m/s; duração 86216217,483162 s | 1,82 × 10⁻¹² m/s |
| Queima ideal: 1500 kg, Isp 315 s, Δv 900 m/s | 379,116046 kg | 0 |

Erro relativo máximo: 3,23 × 10⁻¹⁶. Tolerância geral 10⁻⁶ na unidade do resultado, acima do erro esperado de arredondamento em dupla precisão. No tempo lunar usa-se 0,03 s devido à perda de precisão da anomalia excêntrica na vizinhança do apogeu. As referências são derivadas de vis-viva, terceira lei de Kepler, geometria de velocidades coplanares e equação de Tsiolkovsky. A comparação limita-se aos mesmos modelos idealizados.

A comparação externa com GMAT permanece pendente. Para repeti-la, configure os raios e parâmetros do caso, referenciais inerciais centrados nos respectivos corpos, gravidade monopolar e manobras impulsivas, sem arrasto, J2, terceiros corpos ou pressão de radiação nos vetores analíticos. Os casos lua e Júpiter exigem aplicar as mesmas condições de chegada entre segmentos. As discrepâncias com efemérides e propagação de maior fidelidade devem ser medidas como outro experimento. [NASA Software Catalog](https://software.nasa.gov/software/GSC-19640-1) · [NASA Goddard](https://etd.gsfc.nasa.gov/capabilities/capabilities-listing/general-mission-analysis-tool-gmat) · [NASA Open Data](https://data.nasa.gov/dataset/general-mission-analysis-tool-project).

## Integrador RK4 independente

`npm test -- integrator.test.ts` verifica o integrador TypeScript disponível em `engine/physics/integrator.ts`. Em um oscilador harmônico com solução analítica, o erro de estado em t = 10 é medido com passos 0,4, 0,2 e 0,1; os testes exigem razão de redução entre 15 e 17, coerente com erro global de quarta ordem no regime escolhido. Em uma órbita circular de dois corpos normalizada (μ = r = v = 1), 10.000 passos de 2π/1000 cobrem dez períodos; a energia específica e o módulo do momento angular específicos são calculados em cada passo e devem permanecer a menos de 10⁻⁹ de erro relativo dos valores iniciais. Esse limite é uma tolerância do teste para este cenário, não uma garantia geral para outros passos, órbitas ou perturbações. Não se presume conservação de energia no caso geral com terceiros corpos.

Os demais testes verificam duração zero ou subnormal, último passo parcial, amostragem, arredondamento e rejeição de parâmetros inválidos. A suíte dedicada passou com 6 testes no ambiente de desenvolvimento; não é uma comparação externa nem prova de uso do integrador nas missões. O teste histórico em `physics.test.ts` verifica o desvio radial.
