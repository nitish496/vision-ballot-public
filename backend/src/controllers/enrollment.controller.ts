import type { NextFunction, Request, Response } from "express";
import { faceEnrollmentService } from "../services/faceEnrollment.service";

// Thin HTTP layer only — every decision lives in faceEnrollment.service.ts.
// `req.user` is guaranteed by the authenticate middleware on these routes.
export const enrollmentController = {
  status(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: faceEnrollmentService.status(req.user!) });
    } catch (err) {
      next(err);
    }
  },

  enrollOfficer(req: Request, res: Response, next: NextFunction) {
    try {
      const { username, descriptors } = req.body;
      const data = faceEnrollmentService.enrollOfficer(req.user!, username, descriptors);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  enrollVoter(req: Request, res: Response, next: NextFunction) {
    try {
      const { voterId, descriptors } = req.body;
      const data = faceEnrollmentService.enrollVoter(req.user!, voterId, descriptors);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  reset(req: Request, res: Response, next: NextFunction) {
    try {
      const { kind, label } = req.body;
      res.json({ success: true, data: faceEnrollmentService.reset(req.user!, kind, label) });
    } catch (err) {
      next(err);
    }
  },

  test(req: Request, res: Response, next: NextFunction) {
    try {
      const { kind, label, descriptor } = req.body;
      const data = faceEnrollmentService.test(req.user!, kind, label, descriptor);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
};
