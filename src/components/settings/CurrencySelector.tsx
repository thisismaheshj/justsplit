import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CURRENCIES } from '@/lib/currency';

interface CurrencySelectorProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Codes offered but greyed out, e.g. ones that would rescale stored amounts. */
  disabledCodes?: string[];
  'aria-describedby'?: string;
}

export function CurrencySelector({ id, value, onChange, disabledCodes = [], ...rest }: CurrencySelectorProps) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label="Currency" {...rest}>
        <SelectValue placeholder="Choose a currency" />
      </SelectTrigger>
      <SelectContent>
        {CURRENCIES.map((currency) => (
          <SelectItem key={currency.code} value={currency.code} disabled={disabledCodes.includes(currency.code)}>
            {currency.symbol} {currency.code} — {currency.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
