import { MAX_COLLECTION_BANNER_BYTES } from '@twotune/shared';
import { AppError } from '../../utils/errors.js';

const bannerDataUrlPattern =
  /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i;

function hasExpectedImageSignature(
  contentType: string,
  imageData: Buffer,
): boolean {
  if (contentType === 'image/png') {
    return imageData
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (contentType === 'image/jpeg') {
    return (
      imageData[0] === 0xff && imageData[1] === 0xd8 && imageData[2] === 0xff
    );
  }
  return (
    contentType === 'image/webp' &&
    imageData.subarray(0, 4).toString('ascii') === 'RIFF' &&
    imageData.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

export function getCollectionBannerColumns(
  bannerImage: string | null | undefined,
) {
  if (bannerImage == null) {
    return {
      bannerImageUrl: null,
      bannerImageData: null,
      bannerImageContentType: null,
    };
  }

  const dataUrlMatch = bannerDataUrlPattern.exec(bannerImage);
  if (!dataUrlMatch) {
    return {
      bannerImageUrl: bannerImage,
      bannerImageData: null,
      bannerImageContentType: null,
    };
  }

  const [, imageContentType, encodedImageData] = dataUrlMatch;
  if (!imageContentType || !encodedImageData) {
    throw new AppError(
      400,
      'INVALID_COLLECTION_BANNER',
      'Invalid banner image data.',
    );
  }

  const imageData = Buffer.from(encodedImageData, 'base64');
  if (
    imageData.length === 0 ||
    imageData.length > MAX_COLLECTION_BANNER_BYTES ||
    !hasExpectedImageSignature(imageContentType.toLowerCase(), imageData)
  ) {
    throw new AppError(
      400,
      'INVALID_COLLECTION_BANNER',
      'Banner must be a valid PNG, JPEG, or WebP image no larger than 1 MB.',
    );
  }

  return {
    bannerImageUrl: null,
    bannerImageData: imageData,
    bannerImageContentType: imageContentType.toLowerCase(),
  };
}

export function getCollectionBannerUrl(
  collectionId: string,
  bannerImageUrl: string | null,
  bannerImageContentType: string | null,
  updatedAt: Date,
): string | null {
  if (bannerImageContentType) {
    return `/api/collections/${collectionId}/banner?v=${updatedAt.getTime()}`;
  }
  return bannerImageUrl;
}
