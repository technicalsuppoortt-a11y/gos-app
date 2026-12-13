// Keep bank details structured while preserving previously saved transfer references.
export function normalizeBankTransferDetails(method, allowLegacy = false) {
  if (method.provider !== 'bank') return {};
  const keys = ['bankName', 'accountHolder', 'iban'];
  if (allowLegacy && keys.every(key => method[key] === undefined)) return {};
  const read = (key, label, max) => {
    if (typeof method[key] !== 'string') throw new Error(`${label} is required.`);
    const value = method[key].trim();
    if (!value || value.length > max || /[\u0000-\u001F\u007F]/.test(value)) throw new Error(`Enter a valid ${label}.`);
    return value;
  };
  const bankName = read('bankName', 'Bank name', 120);
  const accountHolder = read('accountHolder', 'Account holder name', 120);
  const iban = read('iban', 'IBAN', 50).replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) throw new Error('Enter a valid IBAN.');
  return { bankName, accountHolder, iban, account: iban };
}
