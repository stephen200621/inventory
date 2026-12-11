export type UserRole = 'admin' | 'staff';

export type TransactionType = 'stock_in' | 'stock_out' | 'adjustment';

export type BarcodeFormat = 'CODE128' | 'EAN13';

export interface Profile {
  id: string;
  full_name: string | null;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface Product {
  id: string;
  barcode: string;
  sku: string | null;
  name: string;
  description: string | null;
  category: string | null;
  price: number;
  image_url: string | null;
  stock_quantity: number;
  reorder_level: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface InventoryTransaction {
  id: string;
  product_id: string;
  user_id: string | null;
  change_amount: number;
  type: TransactionType;
  note: string | null;
  created_at: string;
  product?: Pick<Product, 'id' | 'name' | 'sku' | 'barcode'> | null;
  profile?: Pick<Profile, 'id' | 'full_name' | 'email' | 'role'> | null;
}

export interface BarcodeLog {
  id: string;
  product_id: string;
  generated_by: string | null;
  barcode_format: BarcodeFormat;
  quantity_printed: number;
  created_at: string;
  product?: Pick<Product, 'id' | 'name' | 'sku' | 'barcode'> | null;
  profile?: Pick<Profile, 'id' | 'full_name' | 'email'> | null;
}

export interface AdjustStockResponse {
  product_id: string;
  product_name: string;
  new_stock: number;
  change_amount: number;
  type: TransactionType;
}

export interface BarcodeLookupResult {
  found: boolean;
  source: 'openfoodfacts' | 'upcitemdb' | 'none';
  barcode: string;
  name: string;
  description: string;
  category: string;
  imageUrl: string | null;
  brand?: string;
  rateLimited?: boolean;
  message?: string;
}
