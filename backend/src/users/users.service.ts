import { Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';

export interface EmployeeProfile {
  id: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  office: string;
  role: 'Employee' | 'Admin';
  esgScore: number;
  carbonSaved: number;
  credits: number;
  registeredAt: string;
}

/**
 * Manages corporate employee profiles and ESG balances, backed by PostgreSQL when DATABASE_URL is configured.
 */
@Injectable()
export class UsersService implements OnModuleDestroy {
  private readonly employees = new Map<string, EmployeeProfile>();
  private pool: Pool | null = null;

  constructor() {
    if (process.env.DATABASE_URL) {
      const dbUrl = process.env.DATABASE_URL;
      const explicitSsl = process.env.DATABASE_SSL?.toLowerCase();
      const useSsl =
        explicitSsl === 'true'
          ? true
          : explicitSsl === 'false'
            ? false
            : dbUrl.includes('sslmode=require') || process.env.NODE_ENV === 'production';

      this.pool = new Pool({
        connectionString: dbUrl,
        ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      });
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
  }

  async upsertFromSso(input: {
    ssoId?: string;
    email: string;
    fullName: string;
  }): Promise<EmployeeProfile> {
    const normalizedEmail = input.email.toLowerCase();
    const existing = await this.findByEmail(normalizedEmail);
    if (existing) {
      return existing;
    }

    const role: 'Employee' | 'Admin' = normalizedEmail.startsWith('admin@') ? 'Admin' : 'Employee';
    const profile: EmployeeProfile = {
      id: input.ssoId || `emp-${Date.now()}`,
      name: input.fullName || normalizedEmail.split('@')[0],
      email: normalizedEmail,
      department: 'Corporate',
      designation: role === 'Admin' ? 'System Administrator' : 'Employee',
      office: 'Corporate HQ',
      role,
      esgScore: 0,
      carbonSaved: 0,
      credits: 0,
      registeredAt: new Date().toISOString(),
    };

    this.employees.set(profile.id, profile);

    if (this.pool) {
      await this.pool.query(
        `INSERT INTO ecoride_employees ("id", "name", "email", "department", "designation", "office", "esgScore", "carbonSaved", "credits", "registeredAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT ("email") DO NOTHING`,
        [
          profile.id,
          profile.name,
          profile.email,
          profile.department,
          profile.designation,
          profile.office,
          profile.esgScore,
          profile.carbonSaved,
          profile.credits,
          profile.registeredAt,
        ],
      );
    }

    return profile;
  }

  async findByEmail(email: string): Promise<EmployeeProfile | undefined> {
    const target = email.toLowerCase();
    for (const emp of this.employees.values()) {
      if (emp.email.toLowerCase() === target) {
        return emp;
      }
    }

    if (this.pool) {
      const res = await this.pool.query(
        `SELECT "id", "name", "email", "department", "designation", "office", "esgScore", "carbonSaved", "credits", "registeredAt"
         FROM ecoride_employees WHERE LOWER("email") = $1 LIMIT 1`,
        [target],
      );
      if (res.rows.length > 0) {
        const row = res.rows[0];
        const profile: EmployeeProfile = {
          id: row.id,
          name: row.name,
          email: row.email,
          department: row.department || 'Corporate',
          designation: row.designation || 'Employee',
          office: row.office || 'Corporate HQ',
          role: row.email.toLowerCase().startsWith('admin@') ? 'Admin' : 'Employee',
          esgScore: Number(row.esgScore || 0),
          carbonSaved: Number(row.carbonSaved || 0),
          credits: Number(row.credits || 0),
          registeredAt: row.registeredAt || new Date().toISOString(),
        };
        this.employees.set(profile.id, profile);
        return profile;
      }
    }

    return undefined;
  }

  async findById(id: string): Promise<EmployeeProfile> {
    const cached = this.employees.get(id);
    if (cached) return cached;

    if (this.pool) {
      const res = await this.pool.query(
        `SELECT "id", "name", "email", "department", "designation", "office", "esgScore", "carbonSaved", "credits", "registeredAt"
         FROM ecoride_employees WHERE "id" = $1 LIMIT 1`,
        [id],
      );
      if (res.rows.length > 0) {
        const row = res.rows[0];
        const profile: EmployeeProfile = {
          id: row.id,
          name: row.name,
          email: row.email,
          department: row.department || 'Corporate',
          designation: row.designation || 'Employee',
          office: row.office || 'Corporate HQ',
          role: row.email.toLowerCase().startsWith('admin@') ? 'Admin' : 'Employee',
          esgScore: Number(row.esgScore || 0),
          carbonSaved: Number(row.carbonSaved || 0),
          credits: Number(row.credits || 0),
          registeredAt: row.registeredAt || new Date().toISOString(),
        };
        this.employees.set(profile.id, profile);
        return profile;
      }
    }

    throw new NotFoundException(`Employee ${id} not found`);
  }

  async listAll(): Promise<EmployeeProfile[]> {
    return Array.from(this.employees.values());
  }

  async updateProfile(
    id: string,
    patch: Partial<Pick<EmployeeProfile, 'name' | 'department' | 'designation' | 'office'>>,
  ): Promise<EmployeeProfile> {
    const current = await this.findById(id);
    const updated: EmployeeProfile = { ...current, ...patch };
    this.employees.set(id, updated);
    return updated;
  }

  async awardEsgImpact(id: string, co2SavedKg: number, creditsEarned: number): Promise<EmployeeProfile | null> {
    const current = this.employees.get(id);
    if (!current) return null;

    const updated: EmployeeProfile = {
      ...current,
      carbonSaved: Number((current.carbonSaved + co2SavedKg).toFixed(2)),
      credits: Math.max(0, current.credits + creditsEarned),
      esgScore: Math.min(100, current.esgScore + (creditsEarned > 0 ? 5 : 0)),
    };
    this.employees.set(id, updated);
    return updated;
  }
}
