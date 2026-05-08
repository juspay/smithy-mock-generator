plugins {
    `java`
    id("software.amazon.smithy.gradle.smithy-base") version "1.2.0"
}

repositories {
    mavenCentral()
}

dependencies {
    smithyBuild("com.juspay.smithy:smithy-mock-generator-plugin:0.0.0")
    // Superposition uses aws.protocols#restJson1; pull the AWS traits library in.
    smithyBuild("software.amazon.smithy:smithy-aws-traits:1.50.0")
}
