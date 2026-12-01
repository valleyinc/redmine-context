import { describe, expect, it } from 'vitest';

import { dateFormats, formatDateTime, formatPureDate, type DateFormats } from '../../src/i18n/dates.js';
import * as pkg from '../../src/index.js';

describe('i18n: datas no formato do idioma (#274)', () => {
  const utc = dateFormats('UTC');
  const saoPaulo = dateFormats('America/Sao_Paulo');
  const tokyo = dateFormats('Asia/Tokyo');

  it('formata data com hora em pt-BR no fuso injetado', () => {
    expect(formatDateTime(utc, '2026-11-30T14:05:00Z')).toBe('30/11/2026 14:05');
    expect(formatDateTime(saoPaulo, '2026-11-30T14:05:00Z')).toBe('30/11/2026 11:05');
  });

  it('a conversão de fuso pode mudar o dia', () => {
    expect(formatDateTime(tokyo, '2026-11-30T20:00:00Z')).toBe('01/12/2026 05:00');
    expect(formatDateTime(saoPaulo, '2026-12-01T01:00:00Z')).toBe('30/11/2026 22:00');
  });

  it('meia-noite sai como 00, nunca 24', () => {
    expect(formatDateTime(utc, '2026-01-01T00:01:00Z')).toBe('01/01/2026 00:01');
  });

  // Compara com os componentes locais do Date, que seguem o fuso do processo: vale em qualquer TZ.
  it('sem fuso injetado formata no fuso do sistema', () => {
    const instant = new Date(Date.UTC(2026, 10, 30, 23, 5));
    const pad = (n: number): string => String(n).padStart(2, '0');
    const local = `${pad(instant.getDate())}/${pad(instant.getMonth() + 1)}/${instant.getFullYear()}`;
    const expected = `${local} ${pad(instant.getHours())}:${pad(instant.getMinutes())}`;
    expect(formatDateTime(dateFormats(), instant.toISOString())).toBe(expected);
  });

  it('aceita outro idioma', () => {
    expect(formatDateTime(dateFormats('UTC', 'en-US'), '2026-11-30T14:05:00Z')).toBe('11/30/2026 14:05');
  });

  it('valor que não é data sai como veio', () => {
    expect(formatDateTime(utc, 'ontem')).toBe('ontem');
    expect(formatDateTime(utc, '')).toBe('');
  });

  it('troca espaço especial do ICU (U+202F, U+00A0) por espaço comum', () => {
    const icu = {
      date: { format: () => '30. 11. 2026' },
      time: { format: () => '2:05 PM' },
      pureDate: { format: () => '30. 11. 2026' },
    } as unknown as DateFormats;
    expect(formatDateTime(icu, '2026-11-30T14:05:00Z')).toBe('30. 11. 2026 2:05 PM');
    expect(formatPureDate(icu, '2026-11-30')).toBe('30. 11. 2026');
  });

  it('data pura não sofre conversão de fuso em nenhum fuso', () => {
    expect(formatPureDate(utc, '2026-11-30')).toBe('30/11/2026');
    expect(formatPureDate(saoPaulo, '2026-11-30')).toBe('30/11/2026');
    expect(formatPureDate(tokyo, '2026-11-30')).toBe('30/11/2026');
    expect(formatPureDate(saoPaulo, '2026-01-01')).toBe('01/01/2026');
  });

  it('data pura inválida ou fora do formato YYYY-MM-DD devolve undefined', () => {
    expect(formatPureDate(utc, '2026-02-30')).toBeUndefined();
    expect(formatPureDate(utc, '2026-13-45')).toBeUndefined();
    expect(formatPureDate(utc, '30/11/2026')).toBeUndefined();
    expect(formatPureDate(utc, '2026-11-30T14:05:00Z')).toBeUndefined();
    expect(formatPureDate(utc, '')).toBeUndefined();
  });

  it('a formatação é interna ao core', () => {
    expect('formatDateTime' in pkg).toBe(false);
    expect('dateFormats' in pkg).toBe(false);
  });
});
