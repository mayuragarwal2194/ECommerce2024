const User = require('../models/user');
const generateToken = require('../utils/generateToken');
const sendEmail = require('../utils/sendEmail');
const fs = require('fs');
const path = require('path');
const { uploadBuffer, deleteAsset, isRemoteUrl } = require('../services/mediaService');

const CLOUDINARY_PROFILE_FOLDER = 'marwar_shop/users/profile_pictures';
const USER_PROFILE_UPLOADS_DIR = path.resolve(__dirname, '..', 'uploads', 'user', 'profilePicture');


// Profile
exports.getUserProfile = async (req, res) => {
  try {
    // Assume that the user's ID is sent in the request (e.g., from the token)
    const userId = req.user.id; // Adjust this based on how you set up authentication

    // Find the user by ID
    const user = await User.findById(userId)
      .select('-password') // Exclude the password
      .populate('deliveryInfo');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json(user);
    // console.log(user.deliveryInfo);
  } catch (error) {
    console.error('Error fetching user profile:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

// Controller to edit user details (username and email)
exports.editUser = async (req, res) => {
  const { username, email } = req.body;
  const userId = req.user.id;  // Assuming the user ID comes from the JWT

  try {
    const user = await User.findById(userId);  // Fetch user by ID

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const oldEmail = user.email; // Store the old email

    // Check if email has changed
    if (email && email !== oldEmail) {
      // Check if the new email is already in use by another user
      const existingUser = await User.findOne({ email });

      if (existingUser) {
        return res.status(400).json({ message: 'Email already exists' });
      }

      // Temporarily update email and mark as unverified
      user.email = email;
      user.isVerified = false;

      // Generate a new confirmation token with 1-hour expiry
      const { token: confirmationToken, expiry } = generateToken(20, 3600000);

      user.confirmationToken = confirmationToken;  // Save new token
      user.tokenExpiry = expiry;  // Save token expiry time

      // Save the user with updated email and unverified status
      await user.save();

      // Send confirmation email to the new email address
      const confirmationUrl = `${process.env.API_URL}/api/v1/auth/confirm/${confirmationToken}`;
      const emailTextNew = `Please confirm your new email by clicking the link: ${confirmationUrl}`;
      await sendEmail(user.email, 'Email Confirmation', emailTextNew);

      // Notify the user on the old email address about the change
      const emailTextOld = `Your email was changed to ${email}. If this wasn't you, please contact support.`;
      await sendEmail(oldEmail, 'Email Change Notification', emailTextOld);

      return res.status(200).json({
        message: 'User updated. Please verify your new email address. A notification has also been sent to your old email.',
      });
    }

    // Update username if provided
    if (username) {
      user.username = username;
    }

    // Save any other changes
    await user.save();

    res.status(200).json({ message: 'User updated successfully.' });
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({ message: 'Error updating user details', error });
  }
};

// Update profile picture
exports.updateProfilePicture = async (req, res) => {
  let uploadedAsset = null;
  try {
    const userId = req.user.id; // Get user ID from token
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const file =
      req.file ||
      (Array.isArray(req.files)
        ? req.files.find((item) => item.fieldname === 'profilePicture')
        : null);

    if (!file || !Buffer.isBuffer(file.buffer)) {
      return res.status(400).json({ message: 'No profile picture uploaded' });
    }

    const oldProfilePicture = user.profilePicture;
    const oldPublicId = user.profilePicturePublicId;
    const versionFilter = typeof user.__v === 'number'
      ? { __v: user.__v }
      : { $or: [{ __v: { $exists: false } }, { __v: null }] };

    const uploaded = await uploadBuffer(file.buffer, {
      folder: CLOUDINARY_PROFILE_FOLDER,
      resourceType: 'image',
    });
    uploadedAsset = uploaded;

    // Atomically update only profile picture fields if version matches
    const updatedUser = await User.findOneAndUpdate(
      { _id: userId, ...versionFilter },
      {
        $set: {
          profilePicture: uploaded.url,
          profilePicturePublicId: uploaded.publicId,
        },
        $inc: { __v: 1 },
      },
      { new: true }
    );

    if (!updatedUser) {
      try {
        await deleteAsset(uploaded.publicId, 'image');
      } catch (rollbackErr) {
        console.error('Failed to roll back conflicting profile picture:', rollbackErr.message);
      }
      uploadedAsset = null;
      return res.status(409).json({
        message: 'Profile picture was updated concurrently. Please refresh and try again.',
      });
    }

    // DB persistence succeeded; prevent catch block from rolling back active asset
    uploadedAsset = null;

    // Clean up previous asset only after DB persistence succeeds
    if (oldPublicId && oldPublicId !== uploaded.publicId) {
      try {
        const isReferencedElsewhere = await User.exists({
          _id: { $ne: userId },
          profilePicturePublicId: oldPublicId,
        });
        if (!isReferencedElsewhere) {
          await deleteAsset(oldPublicId, 'image');
        }
      } catch (cleanupErr) {
        console.error('Failed to delete old Cloudinary profile picture:', cleanupErr.message);
      }
    } else if (oldProfilePicture && !isRemoteUrl(oldProfilePicture)) {
      const fullPath = path.resolve(__dirname, '..', oldProfilePicture);
      if (fullPath.startsWith(USER_PROFILE_UPLOADS_DIR + path.sep)) {
        try {
          await fs.promises.unlink(fullPath);
        } catch (unlinkErr) {
          if (unlinkErr.code !== 'ENOENT') {
            console.error('Failed to delete legacy local profile picture:', unlinkErr.message);
          }
        }
      } else {
        console.error('Refusing to delete file outside profile uploads directory:', oldProfilePicture);
      }
    }

    res.json({ message: 'Profile picture updated successfully', profilePicture: updatedUser.profilePicture });
  } catch (error) {
    console.error('Error updating profile picture:', error);

    if (uploadedAsset && uploadedAsset.publicId) {
      try {
        await deleteAsset(uploadedAsset.publicId, 'image');
      } catch (rollbackErr) {
        console.error('Failed to roll back uploaded profile picture:', rollbackErr.message);
      }
    }

    res.status(500).json({ message: 'Internal server error' });
  }
};



