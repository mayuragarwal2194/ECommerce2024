const cloudinary = require('../config/cloudinaryConfig');

/**
 * Ensures Cloudinary credentials are configured before performing API calls.
 */
const ensureConfigured = () => {
  const { cloud_name, api_key, api_secret } = cloudinary.config();
  if (!cloud_name || !api_key || !api_secret) {
    throw new Error(
      'Cloudinary is not configured. Ensure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are set.'
    );
  }
};

const isRemoteUrl = (value) => typeof value === 'string' && /^https?:\/\//i.test(value);

const deduplicateAssets = (assets = []) => {
  if (!Array.isArray(assets)) return [];
  const map = new Map();
  for (const asset of assets) {
    if (asset && asset.publicId && !map.has(asset.publicId)) {
      map.set(asset.publicId, asset);
    }
  }
  return Array.from(map.values());
};

/**
 * Uploads a file buffer to Cloudinary via upload_stream.
 * @param {Buffer} buffer
 * @param {Object} options
 * @param {string} options.folder
 * @param {'image'|'video'} [options.resourceType='image']
 * @returns {Promise<{url: string, publicId: string, resourceType: string}>}
 */
const uploadBuffer = (buffer, { folder, resourceType = 'image' } = {}) => {
  try {
    ensureConfigured();
  } catch (err) {
    return Promise.reject(err);
  }

  if (!Buffer.isBuffer(buffer)) {
    return Promise.reject(new Error('Invalid file buffer provided for Cloudinary upload.'));
  }

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType,
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }
        if (!result || !result.secure_url || !result.public_id) {
          return reject(new Error('Cloudinary upload returned an incomplete response.'));
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          resourceType: result.resource_type || resourceType,
        });
      }
    );

    uploadStream.on('error', (streamError) => {
      reject(streamError);
    });

    uploadStream.end(buffer);
  });
};

/**
 * Uploads multiple file buffers concurrently and rolls back any uploaded assets if any task fails.
 * @param {Array<{buffer: Buffer, folder: string, resourceType?: 'image'|'video', tag?: string}>} tasks
 * @returns {Promise<Array<{url: string, publicId: string, resourceType: string, tag?: string}>>}
 */
const uploadBatch = async (tasks = []) => {
  if (!Array.isArray(tasks) || tasks.length === 0) {
    return [];
  }

  const results = await Promise.allSettled(
    tasks.map(async (task) => {
      const resourceType = task?.resourceType || 'image';
      const asset = await uploadBuffer(task?.buffer, {
        folder: task?.folder,
        resourceType,
      });
      return task?.tag !== undefined ? { ...asset, tag: task.tag } : asset;
    })
  );

  const uploaded = [];
  const errors = [];

  for (const result of results) {
    if (result.status === 'fulfilled') {
      uploaded.push(result.value);
    } else {
      errors.push(result.reason);
    }
  }

  if (errors.length > 0) {
    if (uploaded.length > 0) {
      await deleteAssets(uploaded);
    }
    throw errors[0];
  }

  return uploaded;
};

/**
 * Deletes an asset from Cloudinary using its exact public_id and resource_type.
 * @param {string} publicId
 * @param {'image'|'video'} [resourceType='image']
 * @returns {Promise<Object>}
 */
const deleteAsset = async (publicId, resourceType = 'image') => {
  ensureConfigured();

  if (!publicId || typeof publicId !== 'string') {
    throw new Error('A valid Cloudinary publicId is required for deletion.');
  }

  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: resourceType,
  });

  if (!result || (result.result !== 'ok' && result.result !== 'not found')) {
    throw new Error(
      `Failed to delete Cloudinary asset (${publicId}): ${result ? result.result : 'unknown response'}`
    );
  }

  return result;
};

/**
 * Deletes multiple Cloudinary assets concurrently without throwing on partial failures.
 * @param {Array<{publicId: string, resourceType?: 'image'|'video'}>} assets
 * @returns {Promise<{succeeded: string[], failed: string[], failures: Array<{publicId: string, resourceType: string, error: string}>}>}
 */
const deleteAssets = async (assets = []) => {
  const uniqueAssets = deduplicateAssets(assets);
  if (uniqueAssets.length === 0) {
    return { succeeded: [], failed: [], failures: [] };
  }

  const results = await Promise.allSettled(
    uniqueAssets.map((asset) =>
      deleteAsset(asset.publicId, asset.resourceType || 'image')
    )
  );

  const succeeded = [];
  const failed = [];
  const failures = [];

  results.forEach((result, index) => {
    const asset = uniqueAssets[index];
    const resourceType = asset.resourceType || 'image';

    if (result.status === 'fulfilled') {
      succeeded.push(asset.publicId);
    } else {
      const errorMessage = result.reason?.message || String(result.reason) || 'Cloudinary deletion failed';
      console.error(
        `Failed to delete Cloudinary asset ${asset.publicId} (${resourceType}):`,
        errorMessage
      );
      failed.push(asset.publicId);
      failures.push({
        publicId: asset.publicId,
        resourceType,
        error: errorMessage,
      });
    }
  });

  return { succeeded, failed, failures };
};

module.exports = {
  uploadBuffer,
  uploadBatch,
  deleteAsset,
  deleteAssets,
  deduplicateAssets,
  isRemoteUrl,
};
