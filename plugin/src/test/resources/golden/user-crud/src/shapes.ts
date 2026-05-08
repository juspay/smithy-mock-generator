import type { ShapeTable } from '@smithy-mock-generator/runtime';

export const shapes: ShapeTable = {
  "example#User" : {
    "members" : {
      "userId" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : true,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false,
          "resourceIdentifier" : "userId"
        }
      }
    },
    "kind" : "structure"
  },
  "example#NotFound" : {
    "members" : {
      "message" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : true,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      }
    },
    "errorTrait" : {
      "type" : "client",
      "httpCode" : 404
    },
    "kind" : "structure"
  },
  "smithy.api#String" : {
    "kind" : "string"
  },
  "example#DeleteUserOutput" : {
    "members" : { },
    "kind" : "structure"
  },
  "example#DeleteUserInput" : {
    "members" : {
      "userId" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : true,
          "idempotencyToken" : false,
          "httpLabel" : true,
          "httpPayload" : false,
          "resourceIdentifier" : "userId"
        }
      }
    },
    "kind" : "structure"
  },
  "example#UpdateUserOutput" : {
    "members" : {
      "user" : {
        "target" : "example#UserData",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      }
    },
    "kind" : "structure"
  },
  "example#UserData" : {
    "members" : {
      "userId" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : true,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      },
      "name" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : true,
          "length" : {
            "min" : 1,
            "max" : 50
          },
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      },
      "age" : {
        "target" : "smithy.api#Integer",
        "traits" : {
          "required" : false,
          "range" : {
            "min" : 0,
            "max" : 150
          },
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      },
      "status" : {
        "target" : "example#UserStatus",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      }
    },
    "kind" : "structure"
  },
  "example#UserStatus" : {
    "members" : [ "ACTIVE", "INACTIVE" ],
    "kind" : "enum"
  },
  "smithy.api#Integer" : {
    "kind" : "integer"
  },
  "example#UpdateUserInput" : {
    "members" : {
      "userId" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : true,
          "idempotencyToken" : false,
          "httpLabel" : true,
          "httpPayload" : false,
          "resourceIdentifier" : "userId"
        }
      },
      "name" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      },
      "age" : {
        "target" : "smithy.api#Integer",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      },
      "status" : {
        "target" : "example#UserStatus",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      }
    },
    "kind" : "structure"
  },
  "example#GetUserOutput" : {
    "members" : {
      "user" : {
        "target" : "example#UserData",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      }
    },
    "kind" : "structure"
  },
  "example#GetUserInput" : {
    "members" : {
      "userId" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : true,
          "idempotencyToken" : false,
          "httpLabel" : true,
          "httpPayload" : false,
          "resourceIdentifier" : "userId"
        }
      }
    },
    "kind" : "structure"
  },
  "example#Conflict" : {
    "members" : {
      "message" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : true,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      }
    },
    "errorTrait" : {
      "type" : "client",
      "httpCode" : 409
    },
    "kind" : "structure"
  },
  "example#CreateUserOutput" : {
    "members" : {
      "user" : {
        "target" : "example#UserData",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      }
    },
    "kind" : "structure"
  },
  "example#CreateUserInput" : {
    "members" : {
      "name" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : true,
          "length" : {
            "min" : 1,
            "max" : 50
          },
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      },
      "age" : {
        "target" : "smithy.api#Integer",
        "traits" : {
          "required" : false,
          "range" : {
            "min" : 0,
            "max" : 150
          },
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      },
      "status" : {
        "target" : "example#UserStatus",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      }
    },
    "kind" : "structure"
  },
  "example#ListUsersOutput" : {
    "members" : {
      "users" : {
        "target" : "example#UserList",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      },
      "nextToken" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpPayload" : false
        }
      }
    },
    "kind" : "structure"
  },
  "example#UserList" : {
    "member" : {
      "target" : "example#UserData",
      "traits" : {
        "required" : false,
        "idempotencyToken" : false,
        "httpLabel" : false,
        "httpPayload" : false
      }
    },
    "kind" : "list"
  },
  "example#ListUsersInput" : {
    "members" : {
      "maxResults" : {
        "target" : "smithy.api#Integer",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpQuery" : "maxResults",
          "httpPayload" : false
        }
      },
      "nextToken" : {
        "target" : "smithy.api#String",
        "traits" : {
          "required" : false,
          "idempotencyToken" : false,
          "httpLabel" : false,
          "httpQuery" : "nextToken",
          "httpPayload" : false
        }
      }
    },
    "kind" : "structure"
  }
};
