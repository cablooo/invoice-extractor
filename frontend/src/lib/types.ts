/** Mirrors backend/app/extract/schema.py */
export interface LineItem {
  description: string;
  quantity: number | null;
  unit_price: number | null;
  amount: number | null;
}

export interface InvoiceFields {
  invoice_number: string | null;
  invoice_date: string | null;
  due_date: string | null;
  vendor_name: string | null;
  vendor_vat: string | null;
  customer_name: string | null;
  customer_vat: string | null;
  currency: string | null;
  subtotal: number | null;
  vat_amount: number | null;
  total: number | null;
  line_items: LineItem[];
}

export interface Issue {
  level: 'error' | 'warning' | 'info';
  field: string;
  message: string;
}

export interface ExtractResult {
  file_name: string;
  method?: 'claude' | 'rules';
  note?: string | null;
  fields?: InvoiceFields;
  issues?: Issue[];
  text_preview?: string;
  error?: string;
}

export interface InvoiceDoc {
  id: string;
  file: File;
  url: string;
  status: 'processing' | 'done' | 'error';
  result?: ExtractResult;
}
