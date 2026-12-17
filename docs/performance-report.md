# Relatório de desempenho

A coleta original usou Chrome 158.0.8127.108 em modo headless com ANGLE/SwiftShader, a 1600 × 900. O [JSON original](evidence/before/report.json) registra as amostras emitidas pelo aplicativo. A métrica se atualiza por limiar, por isso várias capturas mostram o mesmo valor. Os números descrevem a renderização por software neste ambiente.

O controle adaptativo usa tempo de quadro para reduzir a qualidade de cena. O cinturão reaproveita três malhas de origem. A densidade de NPCs, partículas e opções de iluminação seguem os controles específicos das cenas. O controle gráfico preserva o passo científico.

Benchmarks em GPU dedicada, percentis de frame time, draw calls, uso de memória e recuperação de dispositivo permanecem pendentes, assim como as metas de 30 e 60 FPS e a medição em GTX 1650.
