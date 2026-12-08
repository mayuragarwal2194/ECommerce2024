const Review = require("../models/review");
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const {
  uploadBatch,
  deleteAssets,
  deduplicateAssets,
  isRemoteUrl,
} = require("../services/mediaService");

const CLOUDINARY_REVIEW_IMAGE_FOLDER = 'marwar_shop/reviews/images';
const CLOUDINARY_REVIEW_VIDEO_FOLDER = 'marwar_shop/reviews/videos';
const REVIEW_UPLOADS_DIR = path.resolve(__dirname, '..', 'uploads', 'reviews');

const extractFilesByField = (files, fieldName) => {
  if (!files) return [];
  if (Array.isArray(files)) {
    return files.filter((file) => file.fieldname === fieldName);
  }
  return Array.isArray(files[fieldName]) ? files[fieldName] : [];
};

const cleanupLegacyLocalFiles = async (filePaths = []) => {
  const localPaths = filePaths.filter((filePath) => filePath && !isRemoteUrl(filePath));
  if (localPaths.length === 0) return [];

  const results = await Promise.allSettled(
    localPaths.map(async (filePath) => {
      const fullPath = path.resolve(__dirname, '..', filePath);
      if (!fullPath.startsWith(REVIEW_UPLOADS_DIR + path.sep)) {
        throw new Error(`Refusing to delete file outside review uploads directory: ${filePath}`);
      }
      try {
        await fs.promises.unlink(fullPath);
      } catch (err) {
        if (err.code !== 'ENOENT') {
          throw err;
        }
      }
    })
  );

  const failures = [];
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.error(
        `Failed to delete legacy local file ${localPaths[index]}:`,
        result.reason?.message || result.reason
      );
      failures.push({
        path: localPaths[index],
        error: result.reason?.message || 'Local file deletion failed',
      });
    }
  });

  return failures;
};

const uploadReviewMedia = async (imageFiles = [], videoFiles = []) => {
  const uploadTasks = [
    ...imageFiles.map((file) => ({
      buffer: file.buffer,
      folder: CLOUDINARY_REVIEW_IMAGE_FOLDER,
      resourceType: 'image',
      tag: 'image',
    })),
    ...videoFiles.map((file) => ({
      buffer: file.buffer,
      folder: CLOUDINARY_REVIEW_VIDEO_FOLDER,
      resourceType: 'video',
      tag: 'video',
    })),
  ];

  if (uploadTasks.length === 0) {
    return { uploadedImages: [], uploadedVideos: [], uploadedAssets: [] };
  }

  const uploadedWithTags = await uploadBatch(uploadTasks);
  const uploadedAssets = uploadedWithTags.map(({ url, publicId, resourceType }) => ({
    url,
    publicId,
    resourceType,
  }));

  return {
    uploadedImages: uploadedAssets.filter((asset) => asset.resourceType === 'image'),
    uploadedVideos: uploadedAssets.filter((asset) => asset.resourceType === 'video'),
    uploadedAssets,
  };
};

// Add Product Review
exports.addReview = async (req, res) => {
  let uploadedAssets = [];
  try {
    // Assuming userId is set in req.user by authentication middleware
    const userId = req.user.id;

    const { productId, rating, reviewTitle, comment } = req.body;

    const imageFiles = extractFilesByField(req.files, 'reviewImages');
    const videoFiles = extractFilesByField(req.files, 'reviewVideos');

    const uploadResult = await uploadReviewMedia(imageFiles, videoFiles);
    uploadedAssets = uploadResult.uploadedAssets;

    const reviewImages = uploadResult.uploadedImages.map((asset) => asset.url);
    const reviewVideos = uploadResult.uploadedVideos.map((asset) => asset.url);

    // Create a new review
    const newReview = new Review({
      productId,
      userId,
      rating,
      reviewTitle,
      comment,
      reviewImages,
      reviewVideos,
      reviewMediaMeta: uploadedAssets,
    });

    // Save the review to the database
    const savedReview = await newReview.save();

    res.status(201).json({ message: 'Review submitted successfully!', review: savedReview });
  } catch (error) {
    console.error('Error during addReview:', error.message);

    // Roll back any Cloudinary assets uploaded during this request
    if (uploadedAssets.length > 0) {
      await deleteAssets(uploadedAssets);
    }

    res.status(500).json({ message: 'Error submitting review', error: error.message });
  }
};

// Edit Review
// exports.editReview = async (req, res) => {
//   try {
//     const userId = req.user.id;
//     const { reviewId, productId, rating, reviewTitle, comment } = req.body;

//     // Fetch the existing review to preserve current images/videos
//     const review = await Review.findById(reviewId);

//     if (!review) {
//       return res.status(404).json({ message: 'Review not found' });
//     }

//     // Ensure the review belongs to the logged-in user
//     if (review.userId.toString() !== userId) {
//       return res.status(403).json({ message: 'You can only edit your own reviews' });
//     }

//     // Handle review images
//     const newReviewImages =
//       req.files?.filter(file => file.fieldname === 'reviewImages').map(file => file.path.replace(/\\/g, '/')) || [];

//     if (newReviewImages.length > 0) {
//       // Delete old review images if new ones are provided
//       review.reviewImages.forEach((imagePath) => {
//         const imageFullPath = path.join(__dirname, '..', imagePath); // Resolve to the absolute path
//         try {
//           if (fs.existsSync(imageFullPath)) {
//             fs.unlinkSync(imageFullPath); // Synchronously delete the old image
//           }
//         } catch (error) {
//           console.error(`Failed to delete image ${imageFullPath}: ${error.message}`);
//         }
//       });
//     }

//     const updatedReviewImages = newReviewImages.length > 0 ? newReviewImages : review.reviewImages;

//     // Handle review videos
//     const newReviewVideos =
//       req.files?.filter(file => file.fieldname === 'reviewVideos').map(file => file.path.replace(/\\/g, '/')) || [];

//     if (newReviewVideos.length > 0) {
//       // Delete old review videos if new ones are provided
//       review.reviewVideos.forEach((videoPath) => {
//         const videoFullPath = path.join(__dirname, '..', videoPath); // Resolve to the absolute path
//         try {
//           if (fs.existsSync(videoFullPath)) {
//             fs.unlinkSync(videoFullPath); // Synchronously delete the old video
//           }
//         } catch (error) {
//           console.error(`Failed to delete video ${videoFullPath}: ${error.message}`);
//         }
//       });
//     }

//     const updatedReviewVideos = newReviewVideos.length > 0 ? newReviewVideos : review.reviewVideos;

//     // Update the review with new data
//     review.productId = productId || review.productId;
//     review.rating = rating || review.rating;
//     review.reviewTitle = reviewTitle || review.reviewTitle;
//     review.comment = comment || review.comment;
//     review.reviewImages = updatedReviewImages;
//     review.reviewVideos = updatedReviewVideos;

//     // Save the updated review
//     const updatedReview = await review.save();

//     res.status(200).json({ message: 'Review updated successfully', review: updatedReview });
//   } catch (error) {
//     console.error(error);
//     res.status(500).json({ message: 'Error updating review', error: error.message });
//   }
// };

// Edit Review
exports.editReview = async (req, res) => {
  let newlyUploadedAssets = [];
  try {
    const userId = req.user.id;
    const { reviewId, productId, rating, reviewTitle, comment } = req.body;

    // Validate reviewId
    if (!mongoose.Types.ObjectId.isValid(reviewId)) {
      return res.status(400).json({ message: 'Invalid review ID' });
    }

    // Fetch the existing review
    const review = await Review.findById(reviewId);
    if (!review || review.isPendingDeletion) {
      return res.status(404).json({ message: 'Review not found' });
    }

    // Ensure the review belongs to the logged-in user
    if (review.userId.toString() !== userId) {
      return res.status(403).json({ message: 'You can only edit your own reviews' });
    }

    // Upload newly submitted media files to Cloudinary
    const newImageFiles = extractFilesByField(req.files, 'reviewImages');
    const newVideoFiles = extractFilesByField(req.files, 'reviewVideos');
    const uploadResult = await uploadReviewMedia(newImageFiles, newVideoFiles);
    newlyUploadedAssets = uploadResult.uploadedAssets;

    const existingMediaMeta = Array.isArray(review.reviewMediaMeta) ? review.reviewMediaMeta : [];
    const existingPendingCleanup = Array.isArray(review.pendingMediaCleanup) ? review.pendingMediaCleanup : [];
    const hasNewImages = uploadResult.uploadedImages.length > 0;
    const hasNewVideos = uploadResult.uploadedVideos.length > 0;

    // Snapshot replaced old media so it is only deleted after DB save succeeds
    const replacedCloudinaryAssets = [
      ...(hasNewImages ? existingMediaMeta.filter((m) => m.resourceType === 'image') : []),
      ...(hasNewVideos ? existingMediaMeta.filter((m) => m.resourceType === 'video') : []),
    ];
    const replacedLocalFiles = [
      ...(hasNewImages ? (review.reviewImages || []).filter((p) => !isRemoteUrl(p)) : []),
      ...(hasNewVideos ? (review.reviewVideos || []).filter((p) => !isRemoteUrl(p)) : []),
    ];

    // Determine final media arrays and metadata
    const updatedReviewImages = hasNewImages
      ? uploadResult.uploadedImages.map((asset) => asset.url)
      : review.reviewImages;
    const updatedReviewVideos = hasNewVideos
      ? uploadResult.uploadedVideos.map((asset) => asset.url)
      : review.reviewVideos;

    const retainedImageMeta = hasNewImages
      ? uploadResult.uploadedImages
      : existingMediaMeta.filter((m) => m.resourceType === 'image');
    const retainedVideoMeta = hasNewVideos
      ? uploadResult.uploadedVideos
      : existingMediaMeta.filter((m) => m.resourceType === 'video');

    const activeMediaMeta = [...retainedImageMeta, ...retainedVideoMeta];
    const activePublicIds = new Set(activeMediaMeta.map((m) => m.publicId));
    const pendingCloudinaryToDelete = deduplicateAssets([
      ...existingPendingCleanup,
      ...replacedCloudinaryAssets,
    ]).filter((asset) => !activePublicIds.has(asset.publicId));

    // Atomically update only if not pending deletion and version matches
    const versionFilter = typeof review.__v === 'number'
      ? { __v: review.__v }
      : { $or: [{ __v: { $exists: false } }, { __v: null }] };

    const updatedReview = await Review.findOneAndUpdate(
      {
        _id: reviewId,
        userId,
        isPendingDeletion: { $ne: true },
        ...versionFilter,
      },
      {
        $set: {
          productId: productId || review.productId,
          rating: rating || review.rating,
          reviewTitle: reviewTitle || review.reviewTitle,
          comment: comment || review.comment,
          reviewImages: updatedReviewImages,
          reviewVideos: updatedReviewVideos,
          reviewMediaMeta: activeMediaMeta,
          pendingMediaCleanup: pendingCloudinaryToDelete,
        },
        $inc: { __v: 1 },
      },
      { new: true, runValidators: true }
    );

    if (!updatedReview) {
      if (newlyUploadedAssets.length > 0) {
        await deleteAssets(newlyUploadedAssets);
      }
      return res.status(409).json({
        message: 'Review was modified or deleted concurrently. Please refresh and try again.',
      });
    }

    // DB persistence succeeded; prevent outer catch from rolling back active media
    newlyUploadedAssets = [];

    // Delete replaced & previously pending media only after atomic DB update succeeds
    const [cloudinaryResult, localFailures] = await Promise.all([
      deleteAssets(pendingCloudinaryToDelete),
      cleanupLegacyLocalFiles(replacedLocalFiles),
    ]);
    const cloudinaryFailures = cloudinaryResult.failures;

    if (pendingCloudinaryToDelete.length > 0) {
      const succeededIds = cloudinaryResult.succeeded;

      if (succeededIds.length > 0) {
        try {
          const pruned = await Review.findOneAndUpdate(
            { _id: reviewId, isPendingDeletion: { $ne: true } },
            { $pull: { pendingMediaCleanup: { publicId: { $in: succeededIds } } } },
            { new: true }
          );
          if (pruned) {
            updatedReview.pendingMediaCleanup = pruned.pendingMediaCleanup;
          }
        } catch (cleanupSaveErr) {
          console.error('Failed to update pendingMediaCleanup after edit:', cleanupSaveErr.message);
        }
      }
    }

    const cleanupErrors = [...cloudinaryFailures, ...localFailures];

    res.status(200).json({
      message: 'Review updated successfully',
      review: updatedReview,
      ...(cleanupErrors.length > 0 ? { cleanupErrors } : {}),
    });
  } catch (error) {
    console.error('Error updating review:', error);

    // Roll back newly uploaded Cloudinary assets if DB save or processing failed
    if (newlyUploadedAssets.length > 0) {
      await deleteAssets(newlyUploadedAssets);
    }

    res.status(500).json({ message: 'Error updating review', error: error.message });
  }
};



// Get reviews for a specific product
exports.getProductReviews = async (req, res) => {
  const { productId } = req.params;
  const { page = 1, limit = 10 } = req.query; // Pagination parameters

  try {
    const activeReviewFilter = { productId, isPendingDeletion: { $ne: true } };

    // Fetch reviews with pagination (excluding pending-deletion reviews)
    const reviews = await Review.find(activeReviewFilter)
      .populate('userId', 'username profilePicture') // Include username and profile picture
      .skip((page - 1) * limit)
      .limit(Number(limit));

    // Total review count and average rating
    const totalReviews = await Review.countDocuments(activeReviewFilter);
    const averageRating = totalReviews > 0
      ? (reviews.reduce((acc, review) => acc + review.rating, 0) / totalReviews).toFixed(1)
      : 'No ratings yet';

    res.status(200).json({ reviews, averageRating, totalReviews });
  } catch (error) {
    console.error('Error fetching reviews:', error);
    res.status(500).json({ message: 'Error fetching reviews', error: error.message });
  }
};

// Delete Review
exports.deleteReview = async (req, res) => {
  try {
    const userId = req.user.id;
    const { reviewId } = req.params;

    // Find the review by ID
    const review = await Review.findById(reviewId);

    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    // Ensure the review belongs to the logged-in user
    if (review.userId.toString() !== userId) {
      return res.status(403).json({ message: 'You can only delete your own reviews' });
    }

    const cloudinaryAssetsToDelete = review.isPendingDeletion
      ? deduplicateAssets(Array.isArray(review.pendingMediaCleanup) ? review.pendingMediaCleanup : [])
      : deduplicateAssets([
          ...(Array.isArray(review.reviewMediaMeta) ? review.reviewMediaMeta : []),
          ...(Array.isArray(review.pendingMediaCleanup) ? review.pendingMediaCleanup : []),
        ]);
    const legacyLocalFilesToDelete = [
      ...(review.reviewImages || []),
      ...(review.reviewVideos || []),
    ].filter((filePath) => !isRemoteUrl(filePath));

    // Atomically claim pending-deletion state before external cleanup
    if (!review.isPendingDeletion) {
      const versionFilter = typeof review.__v === 'number'
        ? { __v: review.__v }
        : { $or: [{ __v: { $exists: false } }, { __v: null }] };

      const claimed = await Review.findOneAndUpdate(
        {
          _id: reviewId,
          userId,
          isPendingDeletion: { $ne: true },
          ...versionFilter,
        },
        {
          $set: {
            isPendingDeletion: true,
            pendingMediaCleanup: cloudinaryAssetsToDelete,
          },
          $inc: { __v: 1 },
        },
        { new: true }
      );

      if (!claimed) {
        return res.status(409).json({
          message: 'Review was modified concurrently. Please refresh and try again.',
        });
      }
    }

    // Clean up associated Cloudinary assets and legacy local files independently
    const [cloudinaryResult, localFailures] = await Promise.all([
      deleteAssets(cloudinaryAssetsToDelete),
      cleanupLegacyLocalFiles(legacyLocalFilesToDelete),
    ]);
    const cloudinaryFailures = cloudinaryResult.failures;

    if (cloudinaryFailures.length > 0) {
      const succeededIds = cloudinaryResult.succeeded;

      if (succeededIds.length > 0) {
        await Review.findOneAndUpdate(
          { _id: reviewId, isPendingDeletion: true },
          { $pull: { pendingMediaCleanup: { publicId: { $in: succeededIds } } } }
        );
      }

      return res.status(500).json({
        message: 'Review deletion pending: media cleanup failed and can be retried',
        cleanupErrors: [...cloudinaryFailures, ...localFailures],
      });
    }

    // Permanently delete the review document only after Cloudinary cleanup succeeds
    await Review.deleteOne({ _id: reviewId, isPendingDeletion: true });

    if (localFailures.length > 0) {
      return res.status(200).json({
        message: 'Review deleted, but some legacy local files failed to clean up',
        cleanupErrors: localFailures,
      });
    }

    res.status(200).json({ message: 'Review deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error deleting review', error: error.message });
  }
};


