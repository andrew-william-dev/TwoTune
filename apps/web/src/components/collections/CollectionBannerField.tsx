import { useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { MAX_COLLECTION_BANNER_BYTES } from '@twotune/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface CollectionBannerFieldProps {
  id: string;
  value: string | null;
  onChange: (value: string | null) => void;
  onBusyChange?: (busy: boolean) => void;
}

export function CollectionBannerField({
  id,
  value,
  onChange,
  onBusyChange,
}: CollectionBannerFieldProps) {
  const [error, setError] = useState<string | null>(null);
  const isStoredUpload = value?.startsWith('/api/collections/') ?? false;
  const linkValue =
    isStoredUpload || value?.startsWith('data:image/') ? '' : (value ?? '');

  const readFile = (file: File | undefined) => {
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setError('Choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > MAX_COLLECTION_BANNER_BYTES) {
      setError('Images must be 1 MB or smaller.');
      return;
    }

    setError(null);
    onBusyChange?.(true);
    const reader = new FileReader();
    reader.onerror = () => {
      setError('Could not read this image. Try another file.');
      onBusyChange?.(false);
    };
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setError('Could not read this image. Try another file.');
        onBusyChange?.(false);
        return;
      }
      onChange(reader.result);
      onBusyChange?.(false);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-2.5">
      <label
        className="text-xs font-medium text-[#D7D7E5]"
        htmlFor={`${id}-url`}
      >
        Banner image (optional)
      </label>
      <Input
        id={`${id}-url`}
        type="url"
        value={linkValue}
        onChange={(event) => {
          setError(null);
          onChange(event.target.value.trim() ? event.target.value : null);
        }}
        placeholder={
          isStoredUpload
            ? 'Uploaded image selected'
            : 'Paste a direct image URL'
        }
        disabled={isStoredUpload}
      />
      {isStoredUpload && (
        <p className="text-xs text-[#A1A1B5]">
          The uploaded image is saved. Choose another file or remove it to
          change the banner.
        </p>
      )}
      <label
        className="flex cursor-pointer items-center gap-2 text-xs text-violet-300 hover:text-violet-200"
        htmlFor={`${id}-file`}
      >
        <ImagePlus className="h-4 w-4" />
        Upload PNG, JPEG, or WebP (max 1 MB)
      </label>
      <Input
        id={`${id}-file`}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="h-auto cursor-pointer py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:text-white"
        onChange={(event) => {
          readFile(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }}
      />
      {error && <p className="text-xs text-red-300">{error}</p>}
      {value && (
        <div className="relative overflow-hidden rounded-xl border border-white/10">
          <img
            src={value}
            alt="Collection banner preview"
            className="h-32 w-full object-cover"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="absolute right-2 top-2"
            onClick={() => {
              setError(null);
              onChange(null);
            }}
          >
            <X className="h-3.5 w-3.5" />
            Remove
          </Button>
        </div>
      )}
    </div>
  );
}
