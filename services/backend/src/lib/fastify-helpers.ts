import { FastifyInstance } from 'fastify'
import { PrismaClient } from '@prisma/client'

export function getPrisma(fastify: FastifyInstance): PrismaClient {
  if (!fastify.prisma) {
    throw new Error('Database not configured')
  }
  return fastify.prisma
}
