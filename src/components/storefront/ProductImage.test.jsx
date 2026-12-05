import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../../lib/supabase', () => ({
  getPublicProductImageUrl: (path) => (path ? `https://cdn.example.com/${path}` : null),
}));

import { ProductImage } from './ProductImage';

describe('ProductImage', () => {
  it('renders fallback placeholder when storagePath is missing', () => {
    render(<ProductImage storagePath={null} alt="Missing item" placeholderText="No image" />);
    expect(screen.getByText('No image')).toBeInTheDocument();
  });

  it('switches to fallback placeholder on image load error', () => {
    render(<ProductImage storagePath="products/bad.jpg" alt="Broken image" placeholderText="Unavailable" />);
    const img = screen.getByRole('img', { name: 'Broken image' });
    fireEvent.error(img);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
  });
});
