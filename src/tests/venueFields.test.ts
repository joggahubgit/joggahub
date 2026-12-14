import { describe, expect, it } from 'vitest';
import { applyCep, formatCep, formatPhoneNumber, isCepOk, joinAddress, joinPhone, orderedSports, parsePhone, splitAddress } from '@/app/lib/venueFields';

describe('telefone', () => {
  it('volta igual ao que estava salvo', () => {
    for (const p of ['+55 (11) 90000-0000', '+353 (1) 234567', '+353 871234567', '']) expect(joinPhone(parsePhone(p))).toBe(p);
  });
  it('separa o DDD de número sem formatação', () => {
    expect(joinPhone(parsePhone('11999998888'))).toBe('+55 (11) 99999-8888');
    expect(joinPhone(parsePhone('1133334444'))).toBe('+55 (11) 3333-4444');
  });
  it('celular e fixo', () => {
    expect(formatPhoneNumber('999998888', '+55')).toBe('99999-8888');
    expect(formatPhoneNumber('33334444', '+55')).toBe('3333-4444');
  });
});

describe('endereço', () => {
  it('abrir e salvar sem mexer não muda o texto', () => {
    for (const address of ['Rua das Areias, 100 — Vila Madalena', 'Rua A, 12, Centro', 'Av. B, 1000 - Pinheiros', 'Rua C, Bloco 2, Centro', '']) {
      expect(joinAddress(splitAddress({ address }))).toBe(address);
    }
  });
  it('separa rua, número e bairro', () => {
    expect(splitAddress({ address: 'Rua A, 12, Centro', cep: '01001000', city: 'São Paulo' }))
      .toEqual({ cep: '01001-000', street: 'Rua A', number: '12', neighborhood: 'Centro', city: 'São Paulo' });
  });
  it('CEP', () => {
    expect(formatCep('010010009')).toBe('01001-000');
    expect([isCepOk(''), isCepOk('01001-000'), isCepOk('01001')]).toEqual([true, true, false]);
  });
  const found = { street: 'Avenida Brigadeiro Faria Lima', neighborhood: 'Pinheiros', city: 'São Paulo' };
  it('CEP da mesma rua mantém o número já escrito', () => {
    const a = splitAddress({ address: 'Av. Brigadeiro Faria Lima, 1000 - Pinheiros' });
    expect(joinAddress(applyCep(a, found))).toBe('Av. Brigadeiro Faria Lima, 1000 - Pinheiros');
  });
  it('CEP de outra rua troca o endereço', () => {
    expect(applyCep(splitAddress({ address: 'Rua A, 12, Centro' }), found))
      .toMatchObject({ street: 'Avenida Brigadeiro Faria Lima', number: '', neighborhood: 'Pinheiros', city: 'São Paulo' });
  });
  it('CEP geral da cidade só preenche a cidade', () => {
    expect(applyCep(splitAddress({ address: 'Rua A, 12, Centro' }), { street: '', neighborhood: '', city: 'Itu' }))
      .toMatchObject({ street: 'Rua A', number: '12', city: 'Itu' });
  });
});

it('modalidade principal é uma das ativas', () => {
  expect(orderedSports(['society', 'beach_tennis'])).toEqual(['beach_tennis', 'society']);
  expect(orderedSports(['society'])).toEqual(['society']);
  expect(orderedSports([])).toEqual([]);
});
