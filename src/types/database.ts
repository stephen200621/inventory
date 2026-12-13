export type UserRole = 'admin' | 'staff';

export type TransactionType = 'stock_in' | 'stock_out' | 'adjustment';

export type BarcodeFormat = 'QRCODE' | 'CODE128' | 'EAN13';

export type UnitStatus = 'generated' | 'in_stock' | 'stocked_out';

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

export interface InventoryUnit {
  id: string;
  product_id: string;
  unit_code: string;
  status: UnitStatus;
  stocked_in_by: string | null;
  stocked_in_at: string | null;
  stocked_out_by: string | null;
  stocked_out_at: string | null;
  created_at: string;
  product?: Product | null;
  stocked_in_profile?: Pick<Profile, 'id' | 'full_name' | 'email'> | null;
  stocked_out_profile?: Pick<Profile, 'id' | 'full_name' | 'email'> | null;
}

export interface InventoryTransaction {
  id: string;
  product_id: string;
  user_id: string | null;
  change_amount: number;
  type: TransactionType;
  unit_code: string | null;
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

export interface ScanUnitResult {
  product_id: string;
  product_name: string;
  unit_code: string;
  new_stock: number;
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
